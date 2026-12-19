import { describe, expect, it } from "vitest";
import type { EditorHunk, HunkStatus } from "../core/domain-types";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { getStoryTicketsForAct } from "../core/content/catalog";
import { CORE_TUNING } from "../core/content/events";
import { hunkCount, ratio, seconds, xp } from "../core/units";
import {
  availableBossId,
  availableBossIds,
  canPromoteToAct2,
  canStartBossNow,
  changeOf,
  changeProgress,
  changesText,
  compactCount,
  compactDollars,
  formatLiveRatePerMin,
  hunkAcceptBounty,
  isTicketFullyPrompted,
} from "./objective-model";

function hunk(status: HunkStatus, id = `h-${status}`): EditorHunk {
  const state = createInitialState(1);
  return {
    id,
    laneIndex: 0,
    ticketId: state.sprint.activeTicketId ?? "t",
    templateId: "x",
    filePath: "src/a.ts",
    lines: [{ kind: "add", text: "x", lineNumber: 1 }],
    status,
    streamProgress: ratio(1),
    bug: null,
    reviewedByPlayer: false,
    createdAtSec: seconds(0),
  };
}

function withHunks(state: GameState, hunks: readonly EditorHunk[]): GameState {
  return { ...state, editor: { ...state.editor, hunks } };
}

describe("helpers", () => {
  it("tracks tri-state prompt progress: done, generated in editor, and remainingPrompts", () => {
    const base = createInitialState(1);
    const sprint = {
      ...base.sprint,
      hunksRequiredForTicket: hunkCount(5),
      hunksCommittedInTicket: hunkCount(1),
    };
    const editor = { ...base.editor, hunksAcceptedSinceLastCommit: hunkCount(1) };
    const state = withHunks({ ...base, sprint, editor }, [
      hunk("accepted", "h-1"),
      hunk("pending", "h-2"),
    ]);
    const progress = changeProgress(state);
    expect(progress).toEqual({
      hasTicket: true,
      done: 2,
      generated: 3,
      remainingPrompts: 2,
      required: 5,
      nextWrite: 4,
      nextAccept: 3,
    });
    const idle = { ...base, sprint: { ...base.sprint, activeTicketId: null } };
    expect(changeProgress(idle).hasTicket).toBe(false);
    expect(changesText(2, 5)).toBe("2 of 5 changes → PR");
    expect(changesText(0, 1)).toBe("0 of 1 change → PR");
    expect(changeOf(3, 5)).toBe("change 3 of 5");
  });

  it("detects a fully prompted ticket", () => {
    const base = createInitialState(1);
    expect(isTicketFullyPrompted(base)).toBe(false);
    expect(isTicketFullyPrompted(withHunks(base, [hunk("streaming")]))).toBe(
      base.sprint.hunksRequiredForTicket <= 1,
    );
  });

  it("prices the LGTM click bounty from live income with the 2× LGTM multiplier", () => {
    const base = createInitialState(1);
    expect(hunkAcceptBounty(base)).toBe(
      CORE_TUNING.economy.hunkAcceptMinDollars * CORE_TUNING.economy.lgtmBountyMultiplier,
    );
    expect(compactDollars(1234)).toBe("$1.2K");
  });

  it("formats compact dollars, counts, and live /min rates across the full K..Dc ladder without commas or e21", () => {
    expect(compactDollars(6.4575e16)).toBe("$64.6Qa");
    expect(compactDollars(1.23e21)).toBe("$1.2Sx");
    expect(compactDollars(1e33)).toBe("$1Dc");
    expect(compactDollars(1e36)).toBe("$1.00e36");
    expect(compactCount(1.5e18)).toBe("1.5Qi");
    expect(compactCount(999_950)).toBe("1M");
    expect(formatLiveRatePerMin(3500 / 60)).toBe("+$3.50K/min");
    expect(formatLiveRatePerMin(1.234e21 / 60)).toBe("+$1.23Sx/min");
  });
});

describe("Acts 2-3 offers", () => {
  const base = createInitialState(1);

  it("allows promotion only once Act 1 is shipped and the XP is in", () => {
    expect(canPromoteToAct2(base)).toBe(false);
    const story = getStoryTicketsForAct(1).map((ticket) => ticket.id);
    const ready: GameState = {
      ...base,
      currencies: { ...base.currencies, xp: xp(CORE_TUNING.economy.act1PromotionXpRequired) },
      sprint: { ...base.sprint, shippedTicketIds: story },
    };
    expect(canPromoteToAct2(ready)).toBe(true);
  });

  it("stays ready after spending XP on Skills (career XP is monotonic)", () => {
    const story = getStoryTicketsForAct(1).map((ticket) => ticket.id);
    const required = CORE_TUNING.economy.act1PromotionXpRequired;
    const spent: GameState = {
      ...base,
      currencies: { ...base.currencies, xp: xp(1) },
      stats: { ...base.stats, lifetimeXp: xp(required + 5) },
      sprint: { ...base.sprint, shippedTicketIds: story },
    };
    expect(canPromoteToAct2(spent)).toBe(true);
  });

  it("offers a boss once its trigger ticket is reached, never while busy", () => {
    expect(availableBossId(base)).toBeNull();
    const reached: GameState = {
      ...base,
      sprint: { ...base.sprint, activeTicketId: "t-20-q4-demo-polish" },
    };
    expect(availableBossId(reached)).toBe("act1_quarter_end_demo");
    expect(availableBossId({ ...reached, bossRetryCooldownSec: seconds(5) })).toBeNull();
  });

  it("keeps the boss queue up through a Golden Prompt or warning, but not under a takeover", () => {
    const reached: GameState = {
      ...base,
      sprint: { ...base.sprint, activeTicketId: "t-20-q4-demo-polish" },
    };
    expect(availableBossIds(reached)).toEqual(["act1_quarter_end_demo"]);
    expect(canStartBossNow(reached)).toBe(true);
    const golden: GameState = {
      ...reached,
      events: {
        ...reached.events,
        activeEvent: {
          kind: "golden_prompt",
          id: "g",
          phase: "active",
          remainingSec: seconds(5),
          durationSec: seconds(10),
          speedMultiplier: 5,
        },
      },
    };
    expect(availableBossIds(golden)).toEqual(["act1_quarter_end_demo"]);
    expect(canStartBossNow(golden)).toBe(false);
    const warned: GameState = {
      ...reached,
      events: {
        ...reached.events,
        pendingWarning: { kind: "incident", message: "PagerDuty", remainingSec: seconds(3) },
      },
    };
    expect(availableBossId(warned)).toBe("act1_quarter_end_demo");
    expect(canStartBossNow(warned)).toBe(false);
    const blocked: GameState = {
      ...reached,
      events: {
        ...reached.events,
        activeEvent: {
          kind: "incident",
          id: "i",
          bugId: "b",
          ticketId: "t-01",
          bugType: "off_by_one",
          severity: "minor",
          errorCode: "E1",
          startedAtSec: seconds(0),
          elapsedSec: seconds(0),
          logLines: [],
          matchedCount: 0,
          requiredMatches: 1,
          phase: "triage",
        },
      },
    };
    expect(availableBossIds(blocked)).toEqual([]);

    const withMinimizedOffer: GameState = {
      ...reached,
      jobHopOffer: {
        fromAct: 2,
        toAct: 3,
        offeredAtSec: seconds(50),
        perkChoices: ["ten_x_engineer", "well_rested", "senior_eyes"],
      },
    };
    expect(availableBossIds(withMinimizedOffer)).toEqual(["act1_quarter_end_demo"]);
  });
});
