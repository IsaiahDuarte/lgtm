import type { EditorHunk, HunkBug } from "../domain-types";
import type { DomainEvent } from "../events";
import { effectiveReviewXp, effectiveSkimAccuracy } from "../formulas";
import { autoScanCleanBountyDollars, effectiveAutoScanChance } from "../formulas-v1";
import { drawFrom } from "../rng";
import type { GameState } from "../state";
import type { StepResult } from "../step-result";
import { canPlayerSpotBug, finalizeReviewedHunk, fixHunkLine } from "./review-finalize";

function applyAutoScanBugFix(state: GameState, hunk: EditorHunk, bug: HunkBug): StepResult {
  const xpGained = effectiveReviewXp(state, "skim");
  const fixedHunk: EditorHunk = {
    ...hunk,
    lines: fixHunkLine(hunk.lines, bug.lineIndex),
    bug: null,
    status: "fixed",
    reviewedByPlayer: true,
    autoScannedBugFixed: true,
  };
  const events: DomainEvent[] = [
    {
      type: "ReviewAutoScanned",
      hunkId: hunk.id,
      caughtBug: true,
      bugKind: bug.bugType,
      xpGained,
    },
    {
      type: "BugCaught",
      hunkId: hunk.id,
      bugType: bug.bugType,
      source: "skim",
      xpEarned: xpGained,
    },
  ];
  return finalizeReviewedHunk(state, fixedHunk, {
    xpEarned: xpGained,
    caughtBugType: bug.bugType,
    events,
    preserveLgtmStreak: true,
  });
}

function scanBuggyHunkAndAccept(state: GameState, hunk: EditorHunk): StepResult {
  const bug = hunk.bug;
  if (bug === null || !canPlayerSpotBug(state, bug.bugType)) {
    return { state, events: [] };
  }
  const accRoll = drawFrom(state.rng, "review", (rng) =>
    rng.nextChance(effectiveSkimAccuracy(state)),
  );
  const withRng: GameState = { ...state, rng: accRoll.rngState };
  if (!accRoll.value) return { state: withRng, events: [] };
  return applyAutoScanBugFix(withRng, hunk, bug);
}

function scanCleanHunkAndAccept(state: GameState, hunk: EditorHunk): StepResult {
  const xpGained = effectiveReviewXp(state, "clean");
  const cleanBounty = autoScanCleanBountyDollars(state);
  const cleanHunk: EditorHunk = {
    ...hunk,
    status: "accepted",
    reviewedByPlayer: true,
  };
  const events: DomainEvent[] = [
    { type: "ReviewAutoScanned", hunkId: hunk.id, caughtBug: false, bugKind: null, xpGained },
    { type: "ReviewCompletedClean", hunkId: hunk.id, xpEarned: xpGained },
  ];
  return finalizeReviewedHunk(state, cleanHunk, {
    xpEarned: xpGained,
    caughtBugType: null,
    events,
    preserveLgtmStreak: true,
    overrideBountyDollars: cleanBounty,
  });
}

/**
 * Pair Agent (Auto-Scan) hook: rolls `effectiveAutoScanChance(state)` for each newly completed
 * streaming hunk. Clean scans auto-approve with XP + bounty; caught bugs auto-fix and auto-approve
 * with Eagle Eye catch bounty + XP, advancing commit/PR progress automatically.
 */
export function tryAutoScanCompletedHunks(
  state: GameState,
  completedHunkIds: readonly string[],
): StepResult {
  if (completedHunkIds.length === 0 || state.upgrades.toggles.yoloMode) {
    return { state, events: [] };
  }
  const scanChance = effectiveAutoScanChance(state);
  if (scanChance <= 0) return { state, events: [] };

  let current = state;
  const events: DomainEvent[] = [];
  for (const hunkId of completedHunkIds) {
    const hunk = current.editor.hunks.find((item) => item.id === hunkId);
    if (hunk?.status !== "pending") continue;
    const roll = drawFrom(current.rng, "review", (rng) => rng.nextChance(scanChance));
    current = { ...current, rng: roll.rngState };
    if (!roll.value) continue;

    const scanned =
      hunk.bug !== null
        ? scanBuggyHunkAndAccept(current, hunk)
        : scanCleanHunkAndAccept(current, hunk);
    current = scanned.state;
    events.push(...scanned.events);
  }
  return { state: current, events };
}
