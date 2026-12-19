import { describe, expect, it } from "vitest";
import { DOPAMINE_TUNING } from "../content/dopamine-tuning";
import type { EditorHunk, PullRequest } from "../domain-types";
import { hunkAcceptBountyDollars } from "../formulas";
import { tryAutoScanCompletedHunks } from "../review/auto-scan";
import v1SaveFixture from "../save/fixtures/v1-save.json";
import v2SaveFixture from "../save/fixtures/v2-save.json";
import { parseSave, serializeSave } from "../save/save-codec";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { arr, hunkCount, ratio, seconds } from "../units";

function makeHunk(id: string, withBug = false): EditorHunk {
  const fix = withBug ? { fixedText: "  return rec?.val ?? 0;", fixedKind: "add" as const } : {};
  return {
    id,
    laneIndex: 0,
    ticketId: "t-05-claims-table",
    templateId: "ht-act1-claim-lookup",
    filePath: "src/claims.ts",
    lines: [
      { lineNumber: 1, kind: "context", text: "export function ok() {" },
      { lineNumber: 2, kind: "add", text: withBug ? "  return rec.val;" : "  return 1;", ...fix },
      { lineNumber: 3, kind: "context", text: "}" },
    ],
    status: "pending",
    streamProgress: ratio(1),
    bug: withBug
      ? { id: `bug-${id}`, bugType: "null_check", severity: "minor", lineIndex: 1, tell: "null" }
      : null,
    reviewedByPlayer: false,
    createdAtSec: seconds(1),
  };
}

function makeInFlightPr(id: string): PullRequest {
  return {
    id,
    ticketId: "t-04-claim-detail",
    commitHashes: ["abc1234"],
    stage: "ci",
    stageRemainingSec: seconds(8),
    stageDurationSec: seconds(8),
    status: "active",
    ciChecksPassed: 1,
    ciChecksTotal: 4,
    bugs: [],
    reviewer: "none",
    bounce: null,
  };
}

describe("V6 P0 review regression tests", () => {
  it("never emits stray CommandRejected when a ticket is filled while PR cap is full and pending hunks remain", () => {
    const base = createInitialState(42);
    const fullPrState: GameState = {
      ...base,
      tutorial: { ...base.tutorial, introCompleted: true },
      upgrades: { ...base.upgrades, tools: { auto_commit: 1 } },
      sprint: {
        ...base.sprint,
        activeTicketId: "t-05-claims-table",
        hunksRequiredForTicket: hunkCount(10),
        hunksCommittedInTicket: hunkCount(10),
      },
      editor: {
        ...base.editor,
        hunksAcceptedSinceLastCommit: hunkCount(5),
        hunks: [makeHunk("h-leftover", false)],
      },
      pipeline: { gitHistory: [], pullRequests: [makeInFlightPr("pr-cap-1")] },
    };

    const accepted = step(fullPrState, { type: "AcceptHunk", hunkId: "h-leftover" });
    expect(accepted.events.some((e) => e.type === "CommandRejected")).toBe(false);
    expect(accepted.events.some((e) => e.type === "HunkAccepted")).toBe(true);
  });

  it("preserves lgtmStreak when Pair Agent (Auto-Scan) auto-accepts a clean hunk or catches a bug", () => {
    let sawClean = false;
    let sawBug = false;
    for (let seed = 1; seed <= 40 && (!sawClean || !sawBug); seed += 1) {
      const base = createInitialState(seed);
      const scanState: GameState = {
        ...base,
        tutorial: { ...base.tutorial, introCompleted: true },
        upgrades: { ...base.upgrades, skills: { auto_scan: 10, skim_accuracy: 10 } },
        stats: { ...base.stats, lgtmStreak: 7 },
        editor: {
          ...base.editor,
          hunks: [makeHunk("h-clean", false), makeHunk("h-buggy", true)],
        },
      };
      const cleanRes = tryAutoScanCompletedHunks(scanState, ["h-clean"]);
      if (cleanRes.events.some((e) => e.type === "ReviewAutoScanned" && !e.caughtBug)) {
        expect(cleanRes.state.stats.lgtmStreak).toBe(7);
        sawClean = true;
      }
      const bugRes = tryAutoScanCompletedHunks(scanState, ["h-buggy"]);
      if (bugRes.events.some((e) => e.type === "ReviewAutoScanned" && e.caughtBug)) {
        expect(bugRes.state.stats.lgtmStreak).toBe(7);
        sawBug = true;
      }
    }
    expect(sawClean).toBe(true);
    expect(sawBug).toBe(true);
  });

  it("Golden Prompt auto-accepts clean pending hunks but leaves pre-existing buggy hunks untouched", () => {
    const base = createInitialState(19);
    const gpState: GameState = {
      ...base,
      tutorial: { ...base.tutorial, introCompleted: true },
      editor: {
        ...base.editor,
        hunks: [makeHunk("h-gp-clean", false), makeHunk("h-gp-buggy", true)],
      },
      events: {
        ...base.events,
        activeEvent: {
          kind: "golden_prompt",
          id: "gp-safe",
          phase: "active",
          remainingSec: seconds(5),
          durationSec: seconds(10),
          speedMultiplier: 5,
        },
      },
    };

    const res = step(gpState, { type: "Tick", dt: seconds(0.2) });
    expect(res.events.some((e) => e.type === "HunkAccepted" && e.hunkId === "h-gp-clean")).toBe(
      true,
    );
    expect(res.events.some((e) => e.type === "HunkAccepted" && e.hunkId === "h-gp-buggy")).toBe(
      false,
    );
    expect(res.state.editor.hunks.find((h) => h.id === "h-gp-buggy")?.status).toBe("pending");
  });

  it("clean review crits emit positive bonusDollars (>= 5x LGTM base) and isolate RNG to the dopamine stream", () => {
    let sawReviewCrit = false;
    for (let seed = 1; seed <= 300 && !sawReviewCrit; seed += 1) {
      const base = createInitialState(seed);
      const revState: GameState = {
        ...base,
        tutorial: { ...base.tutorial, introCompleted: true },
        product: { ...base.product, arr: arr(120_000) },
        editor: {
          ...base.editor,
          hunks: [{ ...makeHunk("h-rev-crit", false), status: "reviewing" }],
        },
      };
      const eventsBefore = revState.rng.streams.events ?? 0;
      const res = step(revState, { type: "ReviewMarkClean", hunkId: "h-rev-crit" });
      expect(res.state.rng.streams.events ?? 0).toBe(eventsBefore);
      expect(res.state.rng.streams.dopamine ?? 0).toBeGreaterThan(0);

      const crit = res.events.find((e) => e.type === "HunkCritted");
      if (crit !== undefined) {
        sawReviewCrit = true;
        const minExpected =
          Math.max(1, hunkAcceptBountyDollars(revState, true)) *
          DOPAMINE_TUNING.crit.reviewCashMultiplier;
        expect(crit.bonusDollars).toBeGreaterThanOrEqual(minExpected);
      }
    }
    expect(sawReviewCrit).toBe(true);
  });

  it("does not double-dip combo and legacy lgtmStreak cash multipliers", () => {
    const base = createInitialState(33);
    const highArr: GameState = { ...base, product: { ...base.product, arr: arr(360_000) } };
    const comboOnly: GameState = {
      ...highArr,
      editor: { ...highArr.editor, comboCount: 20 },
      stats: { ...highArr.stats, lgtmStreak: 0 },
    };
    const comboAndStreak: GameState = {
      ...comboOnly,
      stats: { ...comboOnly.stats, lgtmStreak: 10 },
    };
    expect(hunkAcceptBountyDollars(comboAndStreak, true)).toBe(
      hunkAcceptBountyDollars(comboOnly, true),
    );
  });

  it("hydrates legacy v1 & v2 save fixtures with V6 P0 defaults and round-trips non-zero values", () => {
    for (const fixture of [v1SaveFixture, v2SaveFixture]) {
      const parsed = parseSave(JSON.stringify(fixture));
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.value.state.editor.comboCount).toBe(0);
      expect(parsed.value.state.stats.bestCombo).toBe(0);
      expect(parsed.value.state.events.layoffBlitzRemainingSec).toBe(0);
      expect(parsed.value.state.story.layoffBlitzTicketsShipped).toBe(0);
      expect(parsed.value.state.rng.streams.dopamine).toBeUndefined();

      const mutated: GameState = {
        ...parsed.value.state,
        editor: { ...parsed.value.state.editor, comboCount: 18 },
        stats: { ...parsed.value.state.stats, bestCombo: 35 },
        events: { ...parsed.value.state.events, layoffBlitzRemainingSec: seconds(27.5) },
        story: { ...parsed.value.state.story, layoffBlitzTicketsShipped: 3 },
        rng: {
          ...parsed.value.state.rng,
          streams: { ...parsed.value.state.rng.streams, dopamine: 14 },
        },
      };
      const roundTripped = parseSave(serializeSave(mutated, 1_765_930_000_000));
      expect(roundTripped.ok).toBe(true);
      if (!roundTripped.ok) continue;
      expect(roundTripped.value.state.editor.comboCount).toBe(18);
      expect(roundTripped.value.state.stats.bestCombo).toBe(35);
      expect(roundTripped.value.state.events.layoffBlitzRemainingSec).toBeCloseTo(27.5, 2);
      expect(roundTripped.value.state.story.layoffBlitzTicketsShipped).toBe(3);
      expect(roundTripped.value.state.rng.streams.dopamine).toBe(14);
    }
  });
});
