import { describe, expect, it } from "vitest";
import type { EditorHunk, HunkStatus } from "../core/domain-types";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { getStoryTicketsForAct } from "../core/content/catalog";
import { CORE_TUNING } from "../core/content/events";
import { dollars, hunkCount, ratio, seconds, users, xp } from "../core/units";
import {
  availableBossId,
  canPromoteToAct2,
  changeOf,
  changeProgress,
  changesText,
  compactDollars,
  formatPayoutPreview,
  hunkAcceptBounty,
  isTicketFullyPrompted,
  promptProgressText,
  statusCue,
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

describe("statusCue", () => {
  const base = createInitialState(1);

  it("teaches the loop at second 0, then explains LGTM vs AI Review on the first hunks", () => {
    expect(statusCue(base)).toMatch(/^Tap Prompt Code/);
    expect(statusCue(withHunks(base, [hunk("pending")]))).toBe(
      "LGTM ships now (+$2) · AI Review scans for bugs (+XP) · or tap a buggy line",
    );
    const seasoned = withHunks({ ...base, stats: { ...base.stats, hunksAccepted: 5 } }, [
      hunk("pending"),
    ]);
    expect(statusCue(seasoned)).toBeNull();
    expect(statusCue({ ...base, clock: { ...base.clock, act: 3 } })).toBeNull();
  });

  it("guides a review in progress", () => {
    expect(statusCue(withHunks(base, [hunk("reviewing")]))).toMatch(/buggy line/);
  });

  it("nudges the very first commit, then stays quiet", () => {
    const accepted = {
      ...base,
      stats: { ...base.stats, hunksAccepted: 1 },
      editor: { ...base.editor, hunksAcceptedSinceLastCommit: hunkCount(1) },
    };
    expect(statusCue(accepted)).toMatch(/open a PR/);
    expect(statusCue({ ...accepted, stats: { ...accepted.stats, ticketsShipped: 1 } })).toBeNull();
  });
});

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
    expect(promptProgressText(progress)).toBe("2/5 prompts · 2 left");
    expect(promptProgressText({ ...progress, done: 4, generated: 5, remainingPrompts: 0 })).toBe(
      "4/5 done · 1 to LGTM",
    );
    expect(promptProgressText({ ...progress, done: 5, generated: 5, remainingPrompts: 0 })).toBe(
      "5/5 ready → Open PR",
    );
    const idle = { ...base, sprint: { ...base.sprint, activeTicketId: null } };
    expect(changeProgress(idle).hasTicket).toBe(false);
    expect(changesText(2, 5)).toBe("2 of 5 changes → PR");
    expect(changesText(0, 1)).toBe("0 of 1 change → PR");
    expect(changeOf(3, 5)).toBe("change 3 of 5");
  });

  it("formats active ticket payout preview for desktop and compact 360px phone", () => {
    const copy = formatPayoutPreview({
      usersGained: users(4),
      dollarsPerMin: dollars(10),
      isFridayDeploy: true,
    });
    expect(copy.desktopLead).toBe("Ships for +4 users · ");
    expect(copy.desktopRate).toBe("+$10/min");
    expect(copy.compactLead).toBe("→ +4u · ");
    expect(copy.compactRate).toBe("+$10/m");
    expect(copy.isFridayDeploy).toBe(true);
    expect(copy.ariaLabel).toContain("Friday Deploys");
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
