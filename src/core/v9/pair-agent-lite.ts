import type { EditorHunk } from "../domain-types";
import type { DomainEvent } from "../events";
import { effectiveReviewXp, sumUpgradeEffect } from "../formulas";
import { autoScanCleanBountyDollars } from "../formulas-v1";
import { canPlayerSpotBug, finalizeReviewedHunk, fixHunkLine } from "../review/review-finalize";
import { drawFrom } from "../rng";
import type { GameState } from "../state";
import type { StepResult } from "../step-result";
import { ratio, xp } from "../units";
import type { Ratio } from "../units";
import { getHunkRiskTag } from "./risk-tags";

const PAIR_AGENT_LITE_BUG_CATCH_CHANCE = ratio(0.45);
const MAX_PAIR_AGENT_LITE_CHANCE = 0.2;

/** Returns the Pair Agent Lite ("Rubber Duck") Act 1 boilerplate auto-approve chance (0..0.20). */
export function effectivePairAgentLiteChance(state: GameState): Ratio {
  const raw = sumUpgradeEffect(state, "pair_agent_lite");
  if (raw <= 0) return ratio(0);
  return ratio(Math.min(MAX_PAIR_AGENT_LITE_CHANCE, raw));
}

function acceptCleanLiteHunk(state: GameState, hunk: EditorHunk): StepResult {
  const cleanXp = effectiveReviewXp(state, "clean");
  const cleanHunk: EditorHunk = { ...hunk, status: "accepted", reviewedByPlayer: true };
  const events: DomainEvent[] = [
    { type: "PairAgentLiteEvaluated", hunkId: hunk.id, hadBug: false, caughtBug: false },
    { type: "ReviewCompletedClean", hunkId: hunk.id, xpEarned: cleanXp },
  ];
  return finalizeReviewedHunk(state, cleanHunk, {
    xpEarned: cleanXp,
    caughtBugType: null,
    events,
    preserveLgtmStreak: true,
    overrideBountyDollars: autoScanCleanBountyDollars(state),
  });
}

function evaluateBuggyLiteHunk(state: GameState, hunk: EditorHunk): StepResult {
  const bug = hunk.bug;
  if (bug === null) return acceptCleanLiteHunk(state, hunk);
  const roll = drawFrom(state.rng, "v9", (rng) => rng.nextChance(PAIR_AGENT_LITE_BUG_CATCH_CHANCE));
  const withRng: GameState = { ...state, rng: roll.rngState };
  if (roll.value && canPlayerSpotBug(withRng, bug.bugType)) {
    const catchXp = effectiveReviewXp(withRng, "skim");
    const fixed: EditorHunk = {
      ...hunk,
      lines: fixHunkLine(hunk.lines, bug.lineIndex),
      bug: null,
      status: "fixed",
      reviewedByPlayer: true,
      autoScannedBugFixed: true,
    };
    return finalizeReviewedHunk(withRng, fixed, {
      xpEarned: catchXp,
      caughtBugType: bug.bugType,
      events: [
        { type: "PairAgentLiteEvaluated", hunkId: hunk.id, hadBug: true, caughtBug: true },
        {
          type: "BugCaught",
          hunkId: hunk.id,
          bugType: bug.bugType,
          source: "skim",
          xpEarned: catchXp,
        },
      ],
      preserveLgtmStreak: true,
    });
  }
  const missed: EditorHunk = { ...hunk, status: "accepted", reviewedByPlayer: true };
  return finalizeReviewedHunk(withRng, missed, {
    xpEarned: xp(0),
    caughtBugType: null,
    events: [{ type: "PairAgentLiteEvaluated", hunkId: hunk.id, hadBug: true, caughtBug: false }],
    preserveLgtmStreak: true,
  });
}

/**
 * Pair Agent Lite ("Rubber Duck") hook: rolls 15-20% boilerplate auto-approve on newly completed
 * Act 1 hunks; missed bugs escape into the commit/PR.
 */
export function tryPairAgentLiteOnCompletedHunks(
  state: GameState,
  completedHunkIds: readonly string[],
): StepResult {
  if (completedHunkIds.length === 0 || state.upgrades.toggles.yoloMode) {
    return { state, events: [] };
  }
  const chance = effectivePairAgentLiteChance(state);
  if (chance <= 0) return { state, events: [] };

  let current = state;
  const events: DomainEvent[] = [];
  for (const hunkId of completedHunkIds) {
    const hunk = current.editor.hunks.find((h) => h.id === hunkId);
    if (hunk?.status !== "pending" || getHunkRiskTag(hunk) !== "boilerplate") continue;
    const roll = drawFrom(current.rng, "v9", (rng) => rng.nextChance(chance));
    current = { ...current, rng: roll.rngState };
    if (!roll.value) continue;
    const evaluated =
      hunk.bug === null ? acceptCleanLiteHunk(current, hunk) : evaluateBuggyLiteHunk(current, hunk);
    current = evaluated.state;
    events.push(...evaluated.events);
  }
  return { state: current, events };
}
