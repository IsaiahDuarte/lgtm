import { describe, expect, it } from "vitest";
import type { GoldenPromptState } from "../core/domain-types";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import type { SquawkBanner, SquawkDmDecision } from "../core/squawk-types";
import { seconds } from "../core/units";
import type { ToastItem } from "./event-toast-model";
import {
  goldenClaimLabel,
  goldenTimer,
  goldenTitle,
  offlineToast,
  pickNotice,
  urgentBanner,
} from "./notice-model";

const base = createInitialState(1);

function banner(id: string, priority: SquawkBanner["priority"]): SquawkBanner {
  return {
    id,
    messageId: `m-${id}`,
    channelId: "incidents",
    sender: "dana",
    lineId: "game_start_dana",
    count: 1,
    createdAtSec: seconds(1),
    priority,
  };
}

const decision: SquawkDmDecision = {
  id: "dm-1",
  kind: "review_request",
  sender: "priya",
  lineId: "game_start_dana",
  acceptLabel: "Sure",
  declineLabel: "Not now",
  createdAtSec: seconds(1),
};

function golden(phase: GoldenPromptState["phase"]): GoldenPromptState {
  return {
    kind: "golden_prompt",
    id: "gp-1",
    phase,
    remainingSec: seconds(8),
    durationSec: seconds(12),
    speedMultiplier: 5,
  };
}

const toast: ToastItem = {
  id: "t-1",
  kind: "milestone",
  title: "10 users",
  body: "",
  reward: null,
};

function withAll(): GameState {
  return {
    ...base,
    squawk: {
      ...base.squawk,
      pendingDmDecision: decision,
      activeBanners: [banner("calm", "normal"), banner("loud", "urgent")],
    },
    events: {
      ...base.events,
      activeEvent: golden("drifting"),
      pendingWarning: { kind: "incident", message: "Prod is wobbling", remainingSec: seconds(3) },
    },
  };
}

describe("pickNotice: one notification at a time, by strict priority", () => {
  it("walks DM → Golden → warning → urgent → toast", () => {
    let state = withAll();
    expect(pickNotice(state, toast)?.kind).toBe("dm");
    state = { ...state, squawk: { ...state.squawk, pendingDmDecision: null } };
    expect(pickNotice(state, toast)?.kind).toBe("golden");
    state = { ...state, events: { ...state.events, activeEvent: null } };
    expect(pickNotice(state, toast)?.kind).toBe("warning");
    state = { ...state, events: { ...state.events, pendingWarning: null } };
    expect(pickNotice(state, toast)).toMatchObject({ kind: "urgent", key: "urgent:loud:1" });
    state = { ...state, squawk: { ...state.squawk, activeBanners: [banner("calm", "normal")] } };
    expect(pickNotice(state, toast)).toMatchObject({ kind: "toast", key: "toast:t-1" });
    expect(pickNotice(state, null)).toBeNull();
  });

  it("never surfaces calm chatter", () => {
    expect(urgentBanner([banner("a", "normal")])).toBeNull();
    expect(urgentBanner([banner("a", "urgent"), banner("b", "urgent")])?.id).toBe("b");
  });
});

describe("Golden Prompt bar copy", () => {
  it("names the reward and the countdown", () => {
    expect(goldenTitle(golden("drifting"))).toBe("Golden Prompt · 5× speed");
    expect(goldenTitle(golden("active"))).toBe("Golden Prompt · 5× speed");
    expect(goldenTimer({ ...golden("drifting"), remainingSec: seconds(11) })).toBe("Expires 0:11");
    expect(goldenTimer(golden("drifting"))).toBe("Expires 0:08");
    expect(goldenTimer(golden("active"))).toBe("0:08 left");
    expect(goldenClaimLabel(golden("drifting"))).toMatch(/^Claim Golden Prompt: 5 times speed/);
  });

  it("wraps the offline summary as a celebration toast", () => {
    expect(offlineToast("You earned $5")).toMatchObject({ kind: "offline", body: "You earned $5" });
  });
});
