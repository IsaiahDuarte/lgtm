import { describe, expect, it } from "vitest";
import type { EditorHunk, HunkStatus } from "../core/domain-types";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { getStoryTicketsForAct } from "../core/content/catalog";
import { CORE_TUNING } from "../core/content/events";
import { hunkCount, ratio, seconds, xp } from "../core/units";
import {
  availableBossId,
  canPromoteToAct2,
  changeOf,
  changeProgress,
  changesText,
  compactDollars,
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
});
