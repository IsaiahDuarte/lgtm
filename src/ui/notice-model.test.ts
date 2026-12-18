import { describe, expect, it } from "vitest";
import type { ActiveChallengeState, GoldenPromptState, IncidentState } from "../core/domain-types";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import type { SquawkBanner, SquawkDmDecision } from "../core/squawk-types";
import { dollars, seconds, xp } from "../core/units";
import type { ToastItem } from "./event-toast-model";
import {
  calmPeekBanner,
  challengeGoalText,
  challengeProgressRatio,
  challengeRewardText,
  challengeTimerText,
  goldenClaimLabel,
  goldenTimer,
  goldenTitle,
  noticeLane,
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

const challenge: ActiveChallengeState = {
  id: "chal-1",
  kind: "eod_demo",
  title: "CEO Demo Sprint",
  description: "Ship 1 PR before timer runs out!",
  remainingSec: seconds(41),
  durationSec: seconds(45),
  progress: 0,
  target: 1,
  rewardDollars: dollars(40),
  rewardXp: xp(15),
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
      activeChallenge: challenge,
      activeEvent: golden("drifting"),
      pendingWarning: { kind: "incident", message: "Prod is wobbling", remainingSec: seconds(3) },
    },
  };
}

describe("pickNotice: one notification at a time, by strict priority", () => {
  it("walks DM → Challenge → Golden → warning → urgent → toast → calm peek", () => {
    let state = withAll();
    expect(pickNotice(state, toast)?.kind).toBe("dm");
    state = { ...state, squawk: { ...state.squawk, pendingDmDecision: null } };
    expect(pickNotice(state, toast)).toMatchObject({ kind: "challenge", key: "challenge:chal-1" });
    state = { ...state, events: { ...state.events, activeChallenge: null } };
    expect(pickNotice(state, toast)?.kind).toBe("golden");
    state = { ...state, events: { ...state.events, activeEvent: null } };
    expect(pickNotice(state, toast)?.kind).toBe("warning");
    state = { ...state, events: { ...state.events, pendingWarning: null } };
    expect(pickNotice(state, toast)).toMatchObject({ kind: "urgent", key: "urgent:loud:1" });
    state = { ...state, squawk: { ...state.squawk, activeBanners: [banner("calm", "normal")] } };
    expect(pickNotice(state, toast)).toMatchObject({ kind: "toast", key: "toast:t-1" });
    expect(pickNotice(state, null)).toMatchObject({ kind: "peek", key: "peek:calm" });
    state = { ...state, squawk: { ...state.squawk, activeBanners: [] } };
    expect(pickNotice(state, null)).toBeNull();
  });

  it("gives a waiting calm peek its turn ahead of the next queued toast", () => {
    const calm: GameState = {
      ...base,
      squawk: { ...base.squawk, activeBanners: [banner("calm", "normal")] },
    };
    expect(pickNotice(calm, toast, false, true)).toMatchObject({ kind: "peek", key: "peek:calm" });
    expect(pickNotice(base, toast, false, true)?.kind).toBe("toast");
    const urgent: GameState = {
      ...calm,
      squawk: { ...calm.squawk, activeBanners: [banner("calm", "normal"), banner("x", "urgent")] },
    };
    expect(pickNotice(urgent, toast, false, true)?.kind).toBe("urgent");
  });

  it("routes each item to one lane: gold opportunity, red alarm, or a quiet float", () => {
    let state = withAll();
    const lanes: string[] = [];
    const clears: ((s: GameState) => GameState)[] = [
      (s) => ({ ...s, squawk: { ...s.squawk, pendingDmDecision: null } }),
      (s) => ({ ...s, events: { ...s.events, activeChallenge: null } }),
      (s) => ({ ...s, events: { ...s.events, activeEvent: null } }),
      (s) => ({ ...s, events: { ...s.events, pendingWarning: null } }),
      (s) => ({ ...s, squawk: { ...s.squawk, activeBanners: [] } }),
    ];
    for (const clear of clears) {
      const item = pickNotice(state, toast);
      if (item) lanes.push(noticeLane(item));
      state = clear(state);
    }
    const last = pickNotice(state, toast);
    if (last) lanes.push(noticeLane(last));
    expect(lanes).toEqual(["opportunity", "opportunity", "opportunity", "alarm", "alarm", "float"]);
  });

  it("separates urgent alerts from calm peeks and mutes peeks during Flow State", () => {
    expect(urgentBanner([banner("a", "normal")])).toBeNull();
    expect(urgentBanner([banner("a", "urgent"), banner("b", "urgent")])?.id).toBe("b");
    const withPeek: GameState = {
      ...base,
      squawk: { ...base.squawk, activeBanners: [banner("calm", "normal")] },
    };
    expect(calmPeekBanner(withPeek)?.id).toBe("calm");
    const inFlow: GameState = {
      ...withPeek,
      flow: { ...withPeek.flow, activeRemainingSec: seconds(10) },
    };
    expect(calmPeekBanner(inFlow)).toBeNull();
    expect(pickNotice(inFlow, null)).toBeNull();
  });

  it("never repeats the incident takeover with its own urgent #incidents page", () => {
    const incident: IncidentState = {
      kind: "incident",
      id: "inc-1",
      bugId: "bug-1",
      ticketId: "t-01-blue-button",
      bugType: "null_check",
      severity: "major",
      errorCode: "ERR_NULL",
      startedAtSec: seconds(0),
      elapsedSec: seconds(1),
      logLines: [],
      matchedCount: 0,
      requiredMatches: 3,
      phase: "triage",
    };
    const paged: GameState = {
      ...base,
      events: { ...base.events, activeEvent: incident },
      squawk: { ...base.squawk, activeBanners: [banner("page", "urgent")] },
    };
    expect(pickNotice(paged, null)).toBeNull();
    expect(pickNotice(paged, toast)?.kind).toBe("toast");
  });
});

describe("Active challenge formatting", () => {
  it("formats the classic challenge goals and countdown", () => {
    expect(challengeGoalText(challenge)).toBe("CEO Demo: Ship 1 PR");
    expect(challengeGoalText({ ...challenge, kind: "review_sprint", progress: 1, target: 2 })).toBe(
      "Priya's Audit: 1/2 reviews",
    );
    expect(challengeGoalText({ ...challenge, kind: "skip_tests", progress: 0, target: 1 })).toBe(
      "Skip CI Sprint: Ship 1 PR",
    );
    expect(challengeTimerText(challenge)).toBe("0:41 left");
  });

  it("formats the V4.1 Clean Ship and Token Burn DM challenges", () => {
    expect(challengeGoalText({ ...challenge, kind: "clean_ship", progress: 0, target: 1 })).toBe(
      "Clean Ship: Ship 1 clean PR",
    );
    expect(challengeGoalText({ ...challenge, kind: "clean_ship", progress: 1, target: 3 })).toBe(
      "Clean Ship: 1/3 clean PRs",
    );
    expect(
      challengeGoalText({ ...challenge, kind: "prompt_sprint", progress: 4, target: 10 }),
    ).toBe("Token Burn: 4/10 prompts");
  });

  it("formats the progress ratio and reward preview", () => {
    expect(challengeRewardText(40, 15)).toBe("+$40 · +15 XP");
    expect(challengeProgressRatio(challenge)).toBeCloseTo(41 / 45, 4);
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
