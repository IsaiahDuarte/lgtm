import { describe, expect, it } from "vitest";
import type { EditorHunk, PullRequest } from "../core/domain-types";
import type { DomainEvent } from "../core/events";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { arr, dollars, ratio, seconds, tokens, users, xp } from "../core/units";
import {
  REVIEW_NOTE_MS,
  SHIP_NOTE_MS,
  STEP_NOTE_MS,
  shouldFloatStatusNote,
  statusNoteForEvents,
} from "./review-feedback";

const base = createInitialState(1);

const pending: EditorHunk = {
  id: "h1",
  laneIndex: 0,
  ticketId: "t",
  templateId: "x",
  filePath: "src/a.ts",
  lines: [
    { kind: "context", text: "a", lineNumber: 12 },
    { kind: "add", text: "b", lineNumber: 13 },
  ],
  status: "pending",
  streamProgress: ratio(1),
  bug: null,
  reviewedByPlayer: false,
  createdAtSec: seconds(0),
};

const bounced: PullRequest = {
  id: "pr-7",
  ticketId: "t-x",
  commitHashes: [],
  stage: "ci",
  stageRemainingSec: seconds(0),
  stageDurationSec: seconds(1),
  status: "bounced",
  ciChecksPassed: 0,
  ciChecksTotal: 0,
  bugs: [],
  reviewer: "priya",
  bounce: null,
};

const state: GameState = {
  ...base,
  editor: { ...base.editor, hunks: [pending] },
  pipeline: { ...base.pipeline, pullRequests: [bounced] },
  product: { ...base.product, dollarsPerSec: dollars(0.5) },
};

function note(events: readonly DomainEvent[]) {
  return statusNoteForEvents(events, state);
}

describe("statusNoteForEvents: every review outcome is spelled out", () => {
  it("celebrates player catches and scan catches", () => {
    const tap: DomainEvent = {
      type: "BugCaught",
      hunkId: "h1",
      bugType: "off_by_one",
      source: "review",
      xpEarned: xp(15),
    };
    expect(note([tap])).toEqual({
      text: "Bug caught & fixed: Off-by-one · +15 XP",
      tone: "ok",
      durationMs: REVIEW_NOTE_MS,
    });
    expect(note([{ ...tap, source: "skim", xpEarned: xp(8) }])?.text).toBe(
      "Scan fixed Off-by-one · +8 XP",
    );
    expect(note([{ ...tap, source: "queue" }])).toBeNull();
  });

  it("confirms clean code and warns when a review missed a bug", () => {
    expect(note([{ type: "ReviewCompletedClean", hunkId: "h1", xpEarned: xp(4) }])).toMatchObject({
      text: "Code clean · +4 XP",
      tone: "ok",
    });
    const accepted: Extract<DomainEvent, { type: "HunkAccepted" }> = {
      type: "HunkAccepted",
      hunkId: "h1",
      viaLgtm: false,
      hadBug: true,
      bountyDollars: dollars(1),
    };
    expect(note([accepted])).toMatchObject({
      text: "Missed a bug — it may bounce in CI",
      tone: "warn",
    });
    expect(note([{ ...accepted, viaLgtm: true }])).toBeNull();
    expect(note([{ ...accepted, hadBug: false }])).toBeNull();
  });

  it("counts line-by-line review steps briefly, and lets an outcome win the frame", () => {
    const step: DomainEvent = {
      type: "ReviewLineChecked",
      hunkId: "h1",
      reviewedLines: 2,
      totalLines: 5,
      tokensSpent: tokens(1),
    };
    expect(note([step])).toEqual({
      text: "Checked 2/5 lines",
      tone: "info",
      durationMs: STEP_NOTE_MS,
    });
    expect(note([{ ...step, reviewedLines: 1, totalLines: 1 }])?.text).toBe("Checked 1/1 line");
    const clean: DomainEvent = { type: "ReviewCompletedClean", hunkId: "h1", xpEarned: xp(4) };
    expect(note([step, clean])?.text).toBe("Code clean · +4 XP");
  });

  it("confirms passive auto-scans", () => {
    const scanned: DomainEvent = {
      type: "ReviewAutoScanned",
      hunkId: "h",
      caughtBug: false,
      bugKind: null,
      xpGained: xp(3),
    };
    expect(note([scanned])?.text).toBe("Auto-scanned · looks clean");
    expect(note([{ ...scanned, caughtBug: true }])?.text).toBe("Auto-scan fixed a bug · +3 XP");
  });

  it("explains bounced PRs and celebrates ships", () => {
    const bounce: DomainEvent = {
      type: "PrBounced",
      prId: "pr-7",
      bugType: "null_check",
      caughtBy: "ci",
      isFlaky: false,
    };
    expect(note([bounce])).toMatchObject({
      text: "PR #7 bounced (Missing null check) — fix it below",
      tone: "warn",
    });
    expect(note([{ ...bounce, isFlaky: true }])?.text).toBe(
      "PR #7 bounced (flaky CI) — fix it below",
    );
    const shipped: DomainEvent = {
      type: "TicketShipped",
      ticketId: "unknown",
      prId: "pr-9",
      usersGained: users(1200),
      arrGained: arr(0),
      escapedBugCount: 0,
    };
    expect(note([shipped])).toEqual({
      text: "Shipped PR #9! +1.2K users · +$30/min",
      tone: "shipped",
      durationMs: SHIP_NOTE_MS,
    });
    expect(note([{ ...shipped, escapedBugCount: 2 }])?.text).toMatch(/ · 2 bugs slipped$/);
  });

  it("picks the player's own review outcome over a ship in the same frame", () => {
    const shipped: DomainEvent = {
      type: "TicketShipped",
      ticketId: "unknown",
      prId: "pr-9",
      usersGained: users(1),
      arrGained: arr(0),
      escapedBugCount: 0,
    };
    const clean: DomainEvent = { type: "ReviewCompletedClean", hunkId: "h1", xpEarned: xp(4) };
    expect(note([shipped, clean])?.tone).toBe("ok");
    expect(note([{ type: "ReviewStarted", hunkId: "h1" }])).toBeNull();
  });

  it("suppresses floating pills for in-header review steps and jackpot-covered ships", () => {
    const stepNote = { text: "Checked 1/5 lines", tone: "info" as const, durationMs: STEP_NOTE_MS };
    expect(shouldFloatStatusNote(stepNote, [])).toBe(false);
    const shipNote = {
      text: "Shipped PR #1!",
      tone: "shipped" as const,
      durationMs: SHIP_NOTE_MS,
    };
    const jackpot: DomainEvent = {
      type: "ShipJackpot",
      ticketId: "t-1",
      prId: "pr-1",
      multiplier: 5,
      bonusDollars: dollars(500),
    };
    expect(shouldFloatStatusNote(shipNote, [jackpot])).toBe(false);
    expect(shouldFloatStatusNote(shipNote, [])).toBe(true);
  });
});
