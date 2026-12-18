import type { EditorHunk, HunkBug } from "../domain-types";
import type { DomainEvent } from "../events";
import { effectiveReviewXp, effectiveSkimAccuracy } from "../formulas";
import { effectiveAutoScanChance } from "../formulas-v1";
import { drawFrom } from "../rng";
import type { GameState } from "../state";
import type { StepResult } from "../step-result";
import { addXp } from "../units";
import { canPlayerSpotBug, fixHunkLine, replaceHunk } from "./review-finalize";

function applyAutoScanBugFix(state: GameState, hunk: EditorHunk, bug: HunkBug): StepResult {
  const xpGained = effectiveReviewXp(state, "skim");
  const fixedHunk: EditorHunk = {
    ...hunk,
    lines: fixHunkLine(hunk.lines, bug.lineIndex),
    bug: null,
    reviewedByPlayer: true,
    autoScannedBugFixed: true,
  };
  const replaced = replaceHunk(state, fixedHunk);
  const next: GameState = {
    ...replaced,
    currencies: { ...replaced.currencies, xp: addXp(replaced.currencies.xp, xpGained) },
    stats: {
      ...replaced.stats,
      hunksReviewed: replaced.stats.hunksReviewed + 1,
      bugsCaughtByReview: replaced.stats.bugsCaughtByReview + 1,
      lifetimeXp: addXp(replaced.stats.lifetimeXp, xpGained),
    },
  };
  return {
    state: next,
    events: [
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
    ],
  };
}

function scanBuggyHunkInPlace(state: GameState, hunk: EditorHunk): StepResult {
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

function scanCleanHunkInPlace(state: GameState, hunk: EditorHunk): StepResult {
  const xpGained = effectiveReviewXp(state, "clean");
  const cleanHunk: EditorHunk = { ...hunk, reviewedByPlayer: true };
  const replaced = replaceHunk(state, cleanHunk);
  const next: GameState = {
    ...replaced,
    currencies: { ...replaced.currencies, xp: addXp(replaced.currencies.xp, xpGained) },
    stats: {
      ...replaced.stats,
      hunksReviewed: replaced.stats.hunksReviewed + 1,
      lifetimeXp: addXp(replaced.stats.lifetimeXp, xpGained),
    },
  };
  return {
    state: next,
    events: [
      { type: "ReviewAutoScanned", hunkId: hunk.id, caughtBug: false, bugKind: null, xpGained },
      { type: "ReviewCompletedClean", hunkId: hunk.id, xpEarned: xpGained },
    ],
  };
}

/**
 * Passive F3-A Auto-Scan upgrade hook: rolls `effectiveAutoScanChance(state)` for each newly
 * completed streaming hunk, pre-scanning it in place for bugs/XP while preserving LGTM cadence.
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
      hunk.bug !== null ? scanBuggyHunkInPlace(current, hunk) : scanCleanHunkInPlace(current, hunk);
    current = scanned.state;
    events.push(...scanned.events);
  }
  return { state: current, events };
}
