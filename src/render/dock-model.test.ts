import { describe, expect, it } from "vitest";
import { getStoryTicketsForAct } from "../core/content/catalog";
import { CORE_TUNING } from "../core/content/events";
import type { EditorHunk, HunkStatus, PullRequest } from "../core/domain-types";
import type { DomainEvent } from "../core/events";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { dollars, hunkCount, ratio, seconds, tokens, xp } from "../core/units";
import { popText } from "./clicker-dock";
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
  it("prompts at second 0 and names the token cost", () => {
    const primary = buildDockPrimary(base);
    expect(primary.label).toBe("Prompt Code");
    expect(primary.sub).toBe("Writes change 1 of 1 · Costs 1 token");
    expect(primary.intent).toEqual({ kind: "prompt" });
  });

  it("streams with a progress fill and waits when the ticket is fully written", () => {
    const primary = buildDockPrimary(withHunks(base, [hunk("streaming", 0.4)]));
    expect(primary.label).toBe("Writing code…");
    expect(primary.progress).toBeCloseTo(0.4);
    expect(primary.intent.kind).toBe(base.sprint.hunksRequiredForTicket > 1 ? "prompt" : "wait");
  });

  it("turns into LGTM with its trade-off, then Looks Clean for a legacy reviewing hunk", () => {
    const lgtm = buildDockPrimary(withHunks(base, [hunk("pending")]));
    expect(lgtm.label).toBe("LGTM");
    expect(lgtm.sub).toBe("+$1 · Instant");
    expect(lgtm.ariaLabel).toMatch(/^LGTM/);
    expect(lgtm.intent).toEqual({
      kind: "commands",
      commands: [{ type: "AcceptHunk", hunkId: "h-pending" }],
      thenOpenPr: false,
    });
    const clean = buildDockPrimary(withHunks(base, [hunk("reviewing")]));
    expect(clean.label).toBe("Looks Clean");
    expect(clean.intent).toMatchObject({ commands: [{ type: "ReviewMarkClean" }] });
  });

  it("chains Commit & Open PR when the batch completes the ticket", () => {
    const state = {
      ...base,
      editor: { ...base.editor, hunksAcceptedSinceLastCommit: hunkCount(1) },
    };
    const primary = buildDockPrimary(state);
    expect(primary.label).toBe("Commit & Open PR");
    expect(primary.sub).toBe("Change ready — send PR to ship");
    expect(primary.intent).toEqual({
      kind: "commands",
      commands: [{ type: "CommitHunks" }],
      thenOpenPr: true,
    });
  });

  it("commits a partial batch as Commit (X/Y)", () => {
    const sprint = { ...base.sprint, hunksRequiredForTicket: hunkCount(12) };
    const editor = {
      ...base.editor,
      hunksAcceptedSinceLastCommit: hunkCount(CORE_TUNING.commit.hunksPerCommit),
    };
    const primary = buildDockPrimary({ ...base, sprint, editor });
    expect(primary.label).toBe(`Commit (${String(CORE_TUNING.commit.hunksPerCommit)}/12)`);
    expect(primary.sub).toBe("Save progress toward PR");
    expect(primary.intent).toMatchObject({ thenOpenPr: false });
  });

  it("offers Open PR when the ticket is already fully committed", () => {
    const required = base.sprint.hunksRequiredForTicket;
    const primary = buildDockPrimary({
      ...base,
      sprint: { ...base.sprint, hunksCommittedInTicket: required },
    });
    expect(primary.label).toBe("Open PR");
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
    expect(fix.sub).toBe("Patch caught bug · Costs 2 tokens");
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
  it("shows a 1-step Review beside LGTM (Scan for a legacy reviewing hunk), nothing otherwise", () => {
    expect(buildDockModel(base).secondary).toBeNull();
    expect(buildDockModel(withHunks(base, [hunk("pending")])).secondary).toEqual({
      hunkId: "h-pending",
      label: "Review",
      sub: "1.0s · +XP · 60%",
      key: "R",
      ariaLabel: "Review. 1.0s scan, +XP, 60% catch chance",
      progress: null,
    });
    expect(buildDockModel(withHunks(base, [hunk("reviewing")])).secondary).toMatchObject({
      label: "Scan",
      key: "R",
    });
  });

  it("turns Review into Scanning… with live progress for the scanned hunk only", () => {
    const state = withHunks(base, [hunk("pending")]);
    const scanning = buildDockModel(state, { hunkId: "h-pending", progress: 0.42 }).secondary;
    expect(scanning).toMatchObject({ label: "Scanning…", progress: 0.42 });
    expect(scanning?.sub).toBe("Reading for bugs · 42%");
    const stale = buildDockModel(state, { hunkId: "h-gone", progress: 0.5 }).secondary;
    expect(stale).toMatchObject({ label: "Review", progress: null });
    expect(buildDockModel(state, { hunkId: "h-pending", progress: 1 }).primary.label).toBe("LGTM");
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

describe("popText", () => {
  it("pays out +$ on every accepted hunk and +XP on reviews", () => {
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
  });
});
