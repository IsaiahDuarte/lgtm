import { describe, expect, it } from "vitest";
import { getStoryTicketsForAct } from "../core/content/catalog";
import type { CodeLine, EditorHunk } from "../core/domain-types";
import type { DomainEvent } from "../core/events";
import { createInitialState } from "../core/state";
import type { EscalationItem, GameState, QuarterlyOkrState } from "../core/state";
import { ratio, seconds, tokens, xp } from "../core/units";
import { buildDockModel, buildDockPrimary } from "./dock-model";
import { reviewProgress } from "./dock-review";
import { lineReviewState } from "./editor-active-hunk";
import { buildEditorRows } from "./editor-model";
import { buildFeed } from "./feed-card-model";
import { buildLaneTiles } from "./org-lane-model";
import { shouldFloatStatusNote, statusNoteForEvents } from "./review-feedback";
import { classifySkimRelease, skimProgress01 } from "./v9-batch-skim";
import {
  firstScanIndex,
  isFoldableDiffLine,
  lintFixedLineIndex,
  partitionHunkCode,
} from "./v9-diff-risk";
import { buildEscalationCardModel } from "./v9-escalation-card";
import { buildOkrPillModel, nextSquadIndex } from "./v9-org-ctrl";

const ticketId = getStoryTicketsForAct(1)[0]?.id ?? "t-01-fix-typo";

function makeHunk(id: string, patch: Partial<EditorHunk> = {}): EditorHunk {
  return {
    id,
    laneIndex: 0,
    ticketId,
    templateId: "tpl",
    filePath: "src/billing.ts",
    lines: [
      { lineNumber: 1, kind: "context", text: "// header comment" },
      { lineNumber: 2, kind: "context", text: "import type { Foo } from './foo';" },
      { lineNumber: 3, kind: "add", text: "const charge = computeFee(amount);" },
      { lineNumber: 4, kind: "context", text: "}" },
      { lineNumber: 5, kind: "context", text: "// trailing comment" },
    ],
    status: "pending",
    streamProgress: ratio(1),
    bug: null,
    reviewedByPlayer: false,
    createdAtSec: seconds(1),
    ...patch,
  };
}

describe("V9 §1 Prompt Latch dock mirror", () => {
  it("stays unlatched at Act 1 t=0 and mirrors latched state with release command when engaged", () => {
    const base = createInitialState(1);
    const initial = buildDockPrimary(base);
    expect(initial.latched).toBeUndefined();
    expect(initial.intent).toEqual({ kind: "prompt" });

    const latchedState: GameState = {
      ...base,
      currencies: { ...base.currencies, tokens: tokens(10) },
      upgrades: { ...base.upgrades, tools: { ...base.upgrades.tools, prompt_latch: 1 } },
      v9: { ...base.v9, promptLatchActive: true },
    };
    const primary = buildDockPrimary(latchedState);
    expect(primary.latched).toBe(true);
    expect(primary.sub).toBe("Auto-prompting · tap to release");
    expect(primary.intent).toEqual({
      kind: "commands",
      commands: [{ type: "TogglePromptLatch", enabled: false }],
      thenOpenPr: false,
    });
  });
});

describe("V9 §2 Risk-tagged diff, folded lines & §5 lint stamp", () => {
  it("folds unchanged/boilerplate runs while keeping risky logic and Bug Sense lines visible", () => {
    const hunk = makeHunk("h1", { riskTag: "logic" });
    const part = partitionHunkCode(hunk.id, hunk.lines, hunk.riskTag, -1, true);
    expect(part.segments.map((s) => s.kind)).toEqual(["fold", "line", "fold"]);
    expect([...part.foldedIndices]).toEqual([0, 1, 3, 4]);
    expect(firstScanIndex(hunk.lines.length, 0, part.foldedIndices)).toBe(2);

    const riskyLogicLine: CodeLine = { lineNumber: 1, kind: "add", text: "}" };
    expect(isFoldableDiffLine(riskyLogicLine, "risky", false)).toBe(false);
    expect(isFoldableDiffLine(riskyLogicLine, "boilerplate", false)).toBe(true);
    expect(isFoldableDiffLine({ lineNumber: 1, kind: "context", text: "x" }, "logic", true)).toBe(
      false,
    );
  });

  it("skips folded lines when advancing the review scan cursor", () => {
    const base = createInitialState(1);
    const hunk = makeHunk("h-scan", { status: "reviewing", reviewedLines: 0, riskTag: "logic" });
    const state: GameState = { ...base, editor: { ...base.editor, hunks: [hunk] } };
    const row = buildEditorRows(state, {}).find((r) => r.kind === "active");
    expect(row?.kind).toBe("active");
    if (row?.kind !== "active") return;
    const { foldedIndices } = partitionHunkCode(hunk.id, hunk.lines, hunk.riskTag, -1, true);
    expect(lineReviewState(row, 0, foldedIndices)).toBe("unchecked");
    expect(lineReviewState(row, 2, foldedIndices)).toBe("scanning");
  });

  it("reports collapsed reviewable counts on dock Review N/M matching core ReviewStepLine", () => {
    const base = createInitialState(1);
    const boilerplate = makeHunk("h-bp", {
      riskTag: "boilerplate",
      status: "reviewing",
      reviewedLines: 1,
      lines: [0, 1, 2, 3].map((idx) => ({
        lineNumber: idx + 1,
        kind: "add" as const,
        text: `const row${String(idx)} = ${String(idx)};`,
      })),
    });
    expect(reviewProgress(boilerplate, true)).toEqual({ checked: 1, total: 2 });
    const state: GameState = { ...base, editor: { ...base.editor, hunks: [boilerplate] } };
    expect(buildDockModel(state).secondary?.label).toBe("Review 1/2");
  });

  it("identifies the lint-fixed line index when autoFixedByRule is set", () => {
    expect(lintFixedLineIndex(makeHunk("h-clean"))).toBe(-1);
    expect(lintFixedLineIndex(makeHunk("h-lint", { autoFixedByRule: "rule_null_check" }))).toBe(2);
  });
});

describe("V9 §3 Batch Skim & §4 Priya caught-bug feedback", () => {
  it("classifies pointer release thresholds accurately for Batch Skim hold", () => {
    expect(classifySkimRelease(0)).toBe("tap");
    expect(classifySkimRelease(249)).toBe("tap");
    expect(classifySkimRelease(250)).toBe("cancel");
    expect(classifySkimRelease(1199)).toBe("cancel");
    expect(classifySkimRelease(1200)).toBe("complete");
    expect(skimProgress01(600)).toBe(0.5);
    expect(skimProgress01(1500)).toBe(1);
  });

  it("produces an info float with bug icon when Priya catches a bug on bounce", () => {
    const base = createInitialState(1);
    const events: readonly DomainEvent[] = [
      {
        type: "PrBounced",
        prId: "pr-1",
        bugType: "off_by_one",
        caughtBy: "priya",
        isFlaky: false,
      },
      { type: "PriyaTrustChanged", priyaTrust: 45, priyaCaughtCount: 2, skipsBoilerplate: false },
    ];
    const note = statusNoteForEvents(events, base);
    expect(note).toMatchObject({
      text: "Priya caught a bug · trust +1",
      tone: "info",
      iconId: "bug",
      forceFloat: true,
    });
    expect(note !== null && shouldFloatStatusNote(note, events)).toBe(true);

    const skimEvents: readonly DomainEvent[] = [
      {
        type: "BatchSkimCompleted",
        skimmedCount: 4,
        bugsCaught: 1,
        bugsMissed: 0,
        xpEarned: xp(30),
      },
    ];
    expect(statusNoteForEvents(skimEvents, base)?.text).toContain("Skimmed 4 boilerplate");
  });
});

describe("V9 §6 Foreman Feed handoff badges & flagged-first sorting", () => {
  it("sorts flagged hunks to the top in DOM order and attaches handoff metadata", () => {
    const base = createInitialState(1);
    const hOk = makeHunk("h-ok", {
      handoff: { reviewedByTier: "fast", handoffState: "approved", confidence: ratio(0.8) },
    });
    const hNone = makeHunk("h-none", {
      handoff: { reviewedByTier: "starter", handoffState: "unreviewed", confidence: ratio(0.4) },
    });
    const hFlag = makeHunk("h-flag", {
      handoff: { reviewedByTier: "heavy", handoffState: "flagged", confidence: ratio(0.92) },
    });
    const state: GameState = { ...base, editor: { ...base.editor, hunks: [hOk, hNone, hFlag] } };
    const feed = buildFeed(state);
    expect(feed.cards.map((c) => c.key)).toEqual(["h:h-flag", "h:h-ok", "h:h-none"]);
    expect(feed.cards[0]?.handoff).toMatchObject({ kind: "flag", iconId: "flag", text: "Flagged" });
    expect(feed.cards[1]?.handoff).toMatchObject({ kind: "ok", iconId: "check", text: "Toaster" });
    expect(feed.cards[2]?.handoff).toMatchObject({
      kind: "none",
      iconId: null,
      text: "Unreviewed",
    });
  });
});

describe("V9 §7 Escalation card, §8 Role seats & §10/§11 Org controls", () => {
  it("builds EscalationCardModel with risky vs logic severity and +N count", () => {
    const risky: EscalationItem = {
      id: "esc-1",
      reason: "gatekeeper_risky",
      ticketId,
      hunkId: "h-1",
      filePath: "src/billing.ts",
      agentTier: "heavy",
      confidencePct: 72,
      suspectedBugType: "hardcoded_secret",
      summary: "hardcoded secret",
      createdAtSec: seconds(10),
      playbook: "gatekeeper",
    };
    const logic: EscalationItem = {
      ...risky,
      id: "esc-2",
      reason: "low_confidence",
      suspectedBugType: null,
    };
    expect(buildEscalationCardModel([])).toBeNull();
    expect(buildEscalationCardModel([risky, logic])).toMatchObject({
      id: "esc-1",
      severity: "risky",
      leadText: "Mainframe 72%",
      fileName: "billing.ts",
      confidence01: "0.72",
      moreCountText: "+1",
    });
    expect(buildEscalationCardModel([logic])?.severity).toBe("logic");
  });

  it("maps Era 3 Org Map tiles with seat tier emblem + role icon and full/short labels", () => {
    const base = createInitialState(5);
    const act3: GameState = {
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior" },
      model: { ...base.model, activeModelId: "quill-swarm" },
      swarmLaneCount: 2,
      v9: {
        ...base.v9,
        org: {
          ...base.v9.org,
          seats: [
            { seatId: "seat-coder-1", role: "coder", tier: "workhorse", enabled: true },
            { seatId: "seat-reviewer-1", role: "reviewer", tier: "heavy", enabled: true },
          ],
        },
      },
    };
    const tiles = buildLaneTiles(act3);
    expect(tiles[0]).toMatchObject({
      iconId: "tier-workhorse",
      seatId: "seat-coder-1",
      seatRole: "coder",
      roleIconId: "terminal",
      roleFull: "Coder",
      roleShort: "Code",
    });
    expect(tiles[1]).toMatchObject({
      iconId: "tier-heavy",
      seatId: "seat-reviewer-1",
      seatRole: "reviewer",
      roleIconId: "eye",
      roleFull: "Reviewer",
      roleShort: "Rev",
    });
    expect(tiles[1]?.ariaLabel).toContain("Reviewer");
    expect(tiles[1]?.ariaLabel).toContain("Mainframe tier");
  });

  it("computes OKR pill percentages and wraps squad arrow navigation cleanly", () => {
    const okr: QuarterlyOkrState = {
      quarterIndex: 3,
      okrId: "okr_ship_frenzy",
      title: "Ship Frenzy",
      mutatorId: "okr_ship_frenzy",
      remainingSec: seconds(90),
      durationSec: seconds(180),
      progress: 8,
      target: 12,
      streak: 1,
      completedQuarters: 2,
      failedIncidentsInQuarter: 0,
    };
    expect(buildOkrPillModel(okr)).toMatchObject({ pctText: "67%", isDone: false });
    expect(buildOkrPillModel({ ...okr, progress: 12 }).isDone).toBe(true);
    expect(
      buildOkrPillModel({
        ...okr,
        okrId: "okr_zero_sev1",
        progress: 12,
        failedIncidentsInQuarter: 1,
      }).isDone,
    ).toBe(false);
    expect(nextSquadIndex(0, 2, "ArrowRight")).toBe(1);
    expect(nextSquadIndex(0, 2, "ArrowLeft")).toBe(1);
    expect(nextSquadIndex(0, 1, "ArrowRight")).toBeNull();
  });
});
