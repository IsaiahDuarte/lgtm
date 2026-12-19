import { describe, expect, it } from "vitest";
import { CORE_TUNING } from "../content/events";
import type { EditorHunk } from "../domain-types";
import { effectiveAutoScanChance } from "../formulas-v1";
import { getDerivedStats } from "../selectors/selectors";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { ratio, seconds } from "../units";

function makeStreamingHunk(id: string, withBug: boolean): EditorHunk {
  return {
    id,
    laneIndex: 0,
    ticketId: "t-01-blue-button",
    templateId: "ht-act1-claim-lookup",
    filePath: "src/api/claims/claim-handler.ts",
    lines: [
      { lineNumber: 1, kind: "context", text: "export async function submitClaim(id: string) {" },
      {
        lineNumber: 2,
        kind: "add",
        text: withBug ? "  return record.status;" : "  return record?.status ?? null;",
        ...(withBug
          ? { fixedText: "  return record?.status ?? null;", fixedKind: "add" as const }
          : {}),
      },
      { lineNumber: 3, kind: "context", text: "}" },
    ],
    status: "streaming",
    streamProgress: ratio(0.95),
    bug: withBug
      ? {
          id: `bug-${id}`,
          bugType: "null_check",
          severity: "minor",
          lineIndex: 1,
          tell: "Null dereference",
        }
      : null,
    reviewedByPlayer: false,
    createdAtSec: seconds(0),
  };
}

describe("F3-A passive Auto-Scan upgrade", () => {
  it("reports 0% chance without auto_scan and scales up to maxAutoScanChance with levels", () => {
    const base = createInitialState(50);
    expect(effectiveAutoScanChance(base)).toBe(0);
    expect(getDerivedStats(base).autoScanChance).toBe(0);

    const lv1: GameState = {
      ...base,
      upgrades: { ...base.upgrades, skills: { skim_accuracy: 1, auto_scan: 1 } },
    };
    expect(effectiveAutoScanChance(lv1)).toBeCloseTo(0.1);

    const lv2: GameState = {
      ...base,
      upgrades: { ...base.upgrades, skills: { skim_accuracy: 1, auto_scan: 2 } },
    };
    expect(effectiveAutoScanChance(lv2)).toBeCloseTo(0.2);
    expect(getDerivedStats(lv2).autoScanChance).toBeCloseTo(0.2);

    const lv4: GameState = {
      ...base,
      upgrades: { ...base.upgrades, skills: { skim_accuracy: 1, auto_scan: 4 } },
    };
    expect(effectiveAutoScanChance(lv4)).toBeCloseTo(0.4);

    const capped: GameState = {
      ...base,
      upgrades: { ...base.upgrades, skills: { skim_accuracy: 1, auto_scan: 10 } },
    };
    expect(effectiveAutoScanChance(capped)).toBe(CORE_TUNING.review.maxAutoScanChance);
  });

  it("auto-scans completed streaming hunks for clean XP and bug catches, emitting ReviewAutoScanned", () => {
    let sawBugCatch = false;
    let sawCleanScan = false;

    for (let seed = 1; seed <= 25; seed += 1) {
      const base = createInitialState(seed);
      const withAutoScan: GameState = {
        ...base,
        upgrades: { ...base.upgrades, skills: { skim_accuracy: 4, auto_scan: 4 } },
        editor: { ...base.editor, hunks: [makeStreamingHunk(`h-bug-${String(seed)}`, true)] },
      };
      const resBug = step(withAutoScan, { type: "Tick", dt: seconds(1) });
      const bugEv = resBug.events.find((e) => e.type === "ReviewAutoScanned");
      if (bugEv?.type === "ReviewAutoScanned" && bugEv.caughtBug) {
        sawBugCatch = true;
        expect(bugEv.bugKind).toBe("null_check");
        expect(bugEv.xpGained).toBeGreaterThan(0);
        expect(resBug.state.editor.hunks[0]?.status).toBe("fixed");
        expect(resBug.state.editor.hunks[0]?.bug).toBeNull();
        expect(resBug.state.editor.hunks[0]?.reviewedByPlayer).toBe(true);
        expect(resBug.state.editor.hunks[0]?.autoScannedBugFixed).toBe(true);
        expect(resBug.events.some((e) => e.type === "HunkAccepted" && e.bountyDollars > 0)).toBe(
          true,
        );
        expect(resBug.state.editor.hunksAcceptedSinceLastCommit).toBeGreaterThanOrEqual(1);
      }

      const cleanState: GameState = {
        ...base,
        upgrades: { ...base.upgrades, skills: { skim_accuracy: 4, auto_scan: 4 } },
        editor: { ...base.editor, hunks: [makeStreamingHunk(`h-clean-${String(seed)}`, false)] },
      };
      const resClean = step(cleanState, { type: "Tick", dt: seconds(1) });
      const cleanEv = resClean.events.find((e) => e.type === "ReviewAutoScanned");
      if (cleanEv?.type === "ReviewAutoScanned" && !cleanEv.caughtBug) {
        sawCleanScan = true;
        expect(cleanEv.bugKind).toBeNull();
        expect(cleanEv.xpGained).toBe(
          CORE_TUNING.review.cleanReviewBaseXp + 4 * CORE_TUNING.review.cleanReviewXpPerSkimLevel,
        );
        expect(resClean.state.editor.hunks[0]?.status).toBe("accepted");
        expect(resClean.state.editor.hunks[0]?.reviewedByPlayer).toBe(true);
        expect(resClean.events.some((e) => e.type === "HunkAccepted" && e.bountyDollars > 0)).toBe(
          true,
        );
        expect(resClean.state.editor.hunksAcceptedSinceLastCommit).toBeGreaterThanOrEqual(1);
      }
    }

    expect(sawBugCatch).toBe(true);
    expect(sawCleanScan).toBe(true);
  });

  it("does not trigger Auto-Scan when unowned and leaves legacy SkimHunk backwards-compatible", () => {
    const base = createInitialState(55);
    const streaming: GameState = {
      ...base,
      editor: { ...base.editor, hunks: [makeStreamingHunk("h-no-auto", false)] },
    };
    const ticked = step(streaming, { type: "Tick", dt: seconds(1) });
    expect(ticked.events.some((e) => e.type === "ReviewAutoScanned")).toBe(false);
    expect(ticked.state.editor.hunks[0]?.status).toBe("pending");

    const legacySkim = step(ticked.state, { type: "SkimHunk", hunkId: "h-no-auto" });
    expect(legacySkim.events.some((e) => e.type === "ReviewCompletedClean")).toBe(true);

    // YOLO mode bypasses passive Auto-Scan
    const yoloStreaming: GameState = {
      ...base,
      upgrades: {
        ...base.upgrades,
        skills: { skim_accuracy: 4, auto_scan: 4 },
        toggles: { ...base.upgrades.toggles, yoloMode: true },
      },
      editor: { ...base.editor, hunks: [makeStreamingHunk("h-yolo", false)] },
    };
    const yoloTick = step(yoloStreaming, { type: "Tick", dt: seconds(1) });
    expect(yoloTick.events.some((e) => e.type === "ReviewAutoScanned")).toBe(false);
  });

  it("rejects duplicate manual review or skim on an already auto-scanned hunk while allowing AcceptHunk", () => {
    let scannedState: GameState | null = null;
    let scannedId = "";
    for (let seed = 1; seed <= 25; seed += 1) {
      const base = createInitialState(seed);
      const id = `h-nodup-${String(seed)}`;
      const withAutoScan: GameState = {
        ...base,
        upgrades: { ...base.upgrades, skills: { skim_accuracy: 4, auto_scan: 4 } },
        editor: { ...base.editor, hunks: [makeStreamingHunk(id, false)] },
      };
      const res = step(withAutoScan, { type: "Tick", dt: seconds(1) });
      if (res.events.some((e) => e.type === "ReviewAutoScanned")) {
        scannedState = res.state;
        scannedId = id;
        break;
      }
    }
    expect(scannedState).not.toBeNull();
    if (scannedState === null) return;

    const xpBefore = scannedState.currencies.xp;
    const startRes = step(scannedState, { type: "StartReviewHunk", hunkId: scannedId });
    expect(startRes.events).toEqual([
      { type: "CommandRejected", commandType: "StartReviewHunk", reason: "invalid_stage" },
    ]);
    const tapRes = step(scannedState, { type: "ReviewTapLine", hunkId: scannedId, lineIndex: 1 });
    expect(tapRes.events).toEqual([
      { type: "CommandRejected", commandType: "ReviewTapLine", reason: "invalid_stage" },
    ]);
    const skimRes = step(scannedState, { type: "SkimHunk", hunkId: scannedId });
    expect(skimRes.events).toEqual([
      { type: "CommandRejected", commandType: "SkimHunk", reason: "invalid_stage" },
    ]);
    expect(skimRes.state.currencies.xp).toBe(xpBefore);

    const acceptRes = step(scannedState, { type: "AcceptHunk", hunkId: scannedId });
    expect(acceptRes.events).toEqual([
      { type: "CommandRejected", commandType: "AcceptHunk", reason: "invalid_stage" },
    ]);
  });
});
