import { describe, expect, it } from "vitest";
import { getStoryTicketsForAct } from "../core/content/catalog";
import { CORE_TUNING } from "../core/content/events";
import type { EditorHunk, HunkStatus, PullRequest } from "../core/domain-types";
import type { DomainEvent } from "../core/events";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { dollars, hunkCount, ratio, seconds, tokens, xp } from "../core/units";
import { popText } from "./clicker-dock";
import { popSpecs } from "./dock-pops";
import { buildDockModel, buildDockPrimary } from "./dock-model";

function hunk(status: HunkStatus, progress = 1): EditorHunk {
  const state = createInitialState(1);
  return {
    id: `h-${status}`,
    laneIndex: 0,
    ticketId: state.sprint.activeTicketId ?? "t",
    templateId: "x",
    filePath: "src/a.ts",
    lines: [{ kind: "add", text: "x", lineNumber: 1 }],
    status,
    streamProgress: ratio(progress),
    bug: null,
    reviewedByPlayer: false,
    createdAtSec: seconds(0),
  };
}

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

function withHunks(state: GameState, hunks: readonly EditorHunk[]): GameState {
  return { ...state, editor: { ...state.editor, hunks } };
}

function withPrs(state: GameState, pullRequests: readonly PullRequest[]): GameState {
  return { ...state, pipeline: { ...state.pipeline, pullRequests } };
}

const base = createInitialState(1);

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

  it("turns into LGTM +$X (no stat soup), then Looks clean +XP while reviewing", () => {
    const lgtm = buildDockPrimary(withHunks(base, [hunk("pending")]));
    expect(lgtm.label).toBe("LGTM");
    expect(lgtm.reward).toBe("+$2");
    expect(lgtm.sub).toBe("");
    expect(lgtm.fuel).toBeNull();
    expect(lgtm.ariaLabel).toBe("LGTM +$2");
    expect(lgtm.intent).toEqual({
      kind: "commands",
      commands: [{ type: "AcceptHunk", hunkId: "h-pending" }],
      thenOpenPr: false,
    });
    const clean = buildDockPrimary(withHunks(base, [hunk("reviewing")]));
    expect(clean.label).toBe("Looks clean");
    expect(clean.reward).toBe("+XP");
    expect(clean.intent).toMatchObject({ commands: [{ type: "ReviewMarkClean" }] });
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

describe("buildDockModel: secondary + offers", () => {
  it("offers the single Review verb beside LGTM only for an unreviewed pending hunk", () => {
    expect(buildDockModel(base).secondary).toBeNull();
    const pending = buildDockModel(withHunks(base, [hunk("pending")]));
    expect(pending.secondary).toEqual({
      hunkId: "h-pending",
      label: "Review",
      reward: "+XP",
      key: "R",
      ariaLabel: "Review +XP. Read the change and tap the buggy line",
      command: { type: "StartReviewHunk", hunkId: "h-pending" },
    });
    expect(pending.hint).toBeNull();
    const reviewing = buildDockModel(withHunks(base, [hunk("reviewing")]));
    expect(reviewing.secondary).toBeNull();
    expect(reviewing.hint).toBe("Tap the buggy line");
  });

  it("shows only LGTM for an auto-scanned hunk", () => {
    const scanned = { ...hunk("pending"), reviewedByPlayer: true };
    const model = buildDockModel(withHunks(base, [scanned]));
    expect(model.primary.label).toBe("LGTM");
    expect(model.secondary).toBeNull();
  });

  it("offers promotion and calm-moment bosses above the dock", () => {
    expect(buildDockModel(base).offer).toBeNull();
    const story = getStoryTicketsForAct(1).map((ticket) => ticket.id);
    const ready: GameState = {
      ...base,
      currencies: { ...base.currencies, xp: xp(CORE_TUNING.economy.act1PromotionXpRequired) },
      sprint: { ...base.sprint, shippedTicketIds: story },
    };
    expect(buildDockModel(ready).offer?.command).toEqual({ type: "AdvanceToAct2" });
    const reached = { ...base, sprint: { ...base.sprint, activeTicketId: "t-20-q4-demo-polish" } };
    expect(buildDockModel(reached).offer?.command).toEqual({
      type: "StartBoss",
      bossId: "act1_quarter_end_demo",
    });
    expect(buildDockModel(withHunks(reached, [hunk("pending")])).offer).toBeNull();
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

    const aiReviewed: DomainEvent = {
      type: "HunkAccepted",
      hunkId: "h",
      viaLgtm: false,
      hadBug: false,
      bountyDollars: dollars(1),
      tokensSpent: tokens(1),
    };
    expect(popSpecs(aiReviewed)).toEqual([
      { text: "-1 ◆", tone: "token" },
      { text: "+$1", tone: "cash" },
    ]);
  });
});
