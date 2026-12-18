import { describe, expect, it } from "vitest";
import { CORE_TUNING } from "../core/content/events";
import type { PullRequest } from "../core/domain-types";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { dollars, hunkCount, seconds, tokens, xp } from "../core/units";
import { popText } from "./clicker-dock";
import { popSpecs } from "./dock-pops";
import { buildDockPrimary } from "./dock-model";
import { DOCK_BASE, hunk, reviewingHunk, withHunks } from "./dock-fixtures";

function pr(patch: Partial<PullRequest>): PullRequest {
  return {
    id: "pr-8",
    ticketId: "t-x",
    commitHashes: [],
    stage: "merge",
    stageRemainingSec: seconds(0),
    stageDurationSec: seconds(1),
    status: "active",
    ciChecksPassed: 0,
    ciChecksTotal: 0,
    bugs: [],
    reviewer: "priya",
    bounce: null,
    ...patch,
  };
}

function withPrs(state: GameState, pullRequests: readonly PullRequest[]): GameState {
  return { ...state, pipeline: { ...state.pipeline, pullRequests } };
}

const base = DOCK_BASE;

describe("buildDockPrimary: one spot for every core-loop click", () => {
  it("prompts at second 0 with a fuel gauge inside the button (token cost printed once)", () => {
    const primary = buildDockPrimary(base);
    expect(primary.label).toBe("Prompt");
    expect(primary.reward).toBeNull();
    expect(primary.sub).toBe("1 change left");
    expect(primary.fuel).toMatchObject({ cost: 2, text: `◆ ${String(base.currencies.tokens)}/10` });
    expect(primary.fuel?.pips).toBe(10);
    expect(primary.ariaLabel).toMatch(/^Prompt\. 1 change left\. \d+ of 10 tokens, 2 per prompt$/);
    expect(primary.intent).toEqual({ kind: "prompt" });
  });

  it("switches the fuel gauge from pips to a bar once the tank outgrows 12 pips", () => {
    const big: GameState = {
      ...base,
      currencies: { ...base.currencies, tokens: tokens(15.7), tokenCap: tokens(40) },
    };
    const fuel = buildDockPrimary(big).fuel;
    expect(fuel).toMatchObject({ tokens: 15, cap: 40, pips: null, text: "◆ 15/40" });
    expect(fuel?.ratio).toBeCloseTo(0.375);
  });

  it("streams with a progress fill and waits when the ticket is fully written", () => {
    const primary = buildDockPrimary(withHunks(base, [hunk("streaming", 0.4)]));
    expect(primary.label).toBe("Writing code…");
    expect(primary.progress).toBeCloseTo(0.4);
    expect(primary.intent.kind).toBe(base.sprint.hunksRequiredForTicket > 1 ? "prompt" : "wait");
  });

  it("turns into LGTM +$X (instant cash), then a filling Review N/M key while reviewing", () => {
    const lgtm = buildDockPrimary(withHunks(base, [hunk("pending")]));
    expect(lgtm.label).toBe("LGTM");
    expect(lgtm.reward).toBe("+$2");
    expect(lgtm.streak).toBeNull();
    expect(lgtm.sub).toBe("Instant cash");
    expect(lgtm.fuel).toBeNull();
    expect(lgtm.ariaLabel).toBe("LGTM +$2. Instant cash");
    expect(lgtm.intent).toEqual({
      kind: "commands",
      commands: [{ type: "AcceptHunk", hunkId: "h-pending" }],
      thenOpenPr: false,
    });
    const reviewing = buildDockPrimary(withHunks(base, [reviewingHunk(1, 5)]));
    expect(reviewing.focus).toBe("reviewing");
    expect(reviewing.label).toBe("Review 1/5");
    expect(reviewing.reward).toBe("+XP");
    expect(reviewing.progress).toBeCloseTo(0.2);
    expect(reviewing.sub).toBe("Tap: check next line");
    expect(reviewing.intent).toEqual({
      kind: "commands",
      commands: [{ type: "ReviewStepLine", hunkId: "h-reviewing" }],
      thenOpenPr: false,
    });
  });

  it("shows the LGTM streak multiplier chip from a 2-hunk streak", () => {
    const streaky: GameState = { ...base, stats: { ...base.stats, lgtmStreak: 2 } };
    const lgtm = buildDockPrimary(withHunks(streaky, [hunk("pending")]));
    expect(lgtm.streak).toBe("×1.2");
    expect(lgtm.ariaLabel).toMatch(/^LGTM \+\$\d+ streak ×1\.2\. Instant cash$/);
    const one = buildDockPrimary(
      withHunks({ ...base, stats: { ...base.stats, lgtmStreak: 1 } }, [hunk("pending")]),
    );
    expect(one.streak).toBeNull();
  });

  it("chains Commit & Open PR #N with payout preview when the batch completes the ticket", () => {
    const state = {
      ...base,
      editor: { ...base.editor, hunksAcceptedSinceLastCommit: hunkCount(1) },
    };
    const primary = buildDockPrimary(state);
    expect(primary.label).toBe("Commit & Open PR #1");
    expect(primary.sub).toMatch(/^Prompt ready · \+\d+ users?, \+\$\d+.*\/min$/);
    expect(primary.intent).toEqual({
      kind: "commands",
      commands: [{ type: "CommitHunks" }],
      thenOpenPr: true,
    });
  });

  it("commits a partial batch as Commit (X/Y) naming PR #N", () => {
    const sprint = { ...base.sprint, hunksRequiredForTicket: hunkCount(12) };
    const editor = {
      ...base.editor,
      hunksAcceptedSinceLastCommit: hunkCount(CORE_TUNING.commit.hunksPerCommit),
    };
    const primary = buildDockPrimary({ ...base, sprint, editor });
    expect(primary.label).toBe(`Commit (${String(CORE_TUNING.commit.hunksPerCommit)}/12)`);
    expect(primary.sub).toBe("Save progress toward PR #1");
    expect(primary.intent).toMatchObject({ thenOpenPr: false });
  });

  it("offers Open PR #N when the ticket is already fully committed", () => {
    const required = base.sprint.hunksRequiredForTicket;
    const primary = buildDockPrimary({
      ...base,
      sprint: { ...base.sprint, hunksCommittedInTicket: required },
    });
    expect(primary.label).toBe("Open PR #1");
    expect(primary.intent).toMatchObject({ commands: [{ type: "OpenPullRequest" }] });
  });

  it("merges the in-flight PR first when the pipeline is full", () => {
    const required = base.sprint.hunksRequiredForTicket;
    const committed = { ...base, sprint: { ...base.sprint, hunksCommittedInTicket: required } };
    const full = withPrs(committed, [pr({ status: "waiting_manual" })]);
    expect(buildDockPrimary(full).label).toBe("Merge PR #8");
    expect(buildDockPrimary(withPrs(committed, [pr({})])).intent.kind).toBe("wait");
    const batch = withPrs(
      { ...base, editor: { ...base.editor, hunksAcceptedSinceLastCommit: hunkCount(1) } },
      [pr({})],
    );
    expect(buildDockPrimary(batch).label).toMatch(/^Commit \(/);
  });

  it("puts Merge / Fix in the same spot when no hunk needs judging", () => {
    const merge = buildDockPrimary(withPrs(base, [pr({ status: "waiting_manual" })]));
    expect(merge.label).toBe("Merge PR #8");
    expect(merge.sub).toBe("Ship to users (+users & $/min)");
    expect(merge.intent).toMatchObject({ commands: [{ type: "ManualAdvancePr", prId: "pr-8" }] });
    const bounce = { bugType: "off_by_one" as const, caughtBy: "ci" as const, isFlaky: false };
    const fix = buildDockPrimary(withPrs(base, [pr({ status: "bounced", bounce })]));
    expect(fix.label).toBe("Fix PR #8");
    expect(fix.sub).toBe("Patch caught bug · -2 ◆");
    const lowTokens = { ...base, currencies: { ...base.currencies, tokens: tokens(1) } };
    const cantFix = buildDockPrimary(withPrs(lowTokens, [pr({ status: "bounced", bounce })]));
    expect(cantFix.focus).toBe("limited");
    expect(cantFix.intent.kind).toBe("wait");
    const freeMergeWins = buildDockPrimary(
      withPrs(lowTokens, [
        pr({ id: "pr-8", status: "bounced", bounce }),
        pr({ id: "pr-9", status: "waiting_manual" }),
      ]),
    );
    expect(freeMergeWins.label).toBe("Merge PR #9");
    const judging = withHunks(withPrs(base, [pr({ status: "waiting_manual" })]), [hunk("pending")]);
    expect(buildDockPrimary(judging).label).toBe("LGTM");
  });

  it("counts down a token refill and waits while a PR ships", () => {
    const limited = buildDockPrimary({
      ...base,
      currencies: { ...base.currencies, tokens: tokens(0) },
    });
    expect(limited.label).toBe("Refilling tokens…");
    expect(limited.sub).toMatch(/^Next prompt in \d+:\d\d$/);
    expect(limited.intent.kind).toBe("wait");
    const shipping = withPrs({ ...base, sprint: { ...base.sprint, activeTicketId: null } }, [
      pr({}),
    ]);
    expect(buildDockPrimary(shipping).label).toBe("PR #8 shipping…");
    const done = { ...base, sprint: { ...base.sprint, activeTicketId: null } };
    expect(buildDockPrimary(done).focus).toBe("done");
  });
});

describe("popText & popSpecs", () => {
  it("pays out +$ on accepted hunks, +XP on reviews, and -N ◆ token pops on spend events", () => {
    const accepted: DomainEvent = {
      type: "HunkAccepted",
      hunkId: "h",
      viaLgtm: true,
      hadBug: false,
      bountyDollars: dollars(1200),
    };
    expect(popText(accepted)).toBe("+$1.2K");
    expect(popText({ type: "ReviewCompletedClean", hunkId: "h", xpEarned: xp(6) })).toBe("+6 XP");
    expect(popText({ type: "ReviewStarted", hunkId: "h" })).toBeNull();

    const streamed: DomainEvent = {
      type: "HunkStreamed",
      hunkId: "h",
      ticketId: "t-01",
      lineCount: 4,
      tokensSpent: tokens(2),
    };
    expect(popSpecs(streamed)).toEqual([{ text: "-2 ◆", tone: "token" }]);

    const firstStep: DomainEvent = {
      type: "ReviewLineChecked",
      hunkId: "h",
      reviewedLines: 1,
      totalLines: 5,
      tokensSpent: tokens(1),
    };
    expect(popSpecs(firstStep)).toEqual([{ text: "-1 ◆", tone: "token" }]);
    expect(popSpecs({ ...firstStep, reviewedLines: 2, tokensSpent: tokens(0) })).toEqual([]);

    const reviewAccepted: DomainEvent = {
      type: "HunkAccepted",
      hunkId: "h",
      viaLgtm: false,
      hadBug: false,
      bountyDollars: dollars(0),
      tokensSpent: tokens(1),
    };
    expect(popSpecs(reviewAccepted)).toEqual([{ text: "-1 ◆", tone: "token" }]);
    expect(popSpecs({ ...reviewAccepted, tokensSpent: tokens(0) })).toEqual([]);
    expect(popText(reviewAccepted)).toBeNull();
    const caught: DomainEvent = {
      type: "BugCaught",
      hunkId: "h",
      bugType: "off_by_one",
      source: "review",
      xpEarned: xp(15),
    };
    expect(popSpecs(caught)).toEqual([{ text: "+15 XP", tone: "xp" }]);
  });
});
