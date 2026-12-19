import { CORE_TUNING } from "../content/events";
import type { EditorHunk } from "../domain-types";
import { breakShipCombo } from "../editor/dopamine";
import type { DomainEvent } from "../events";
import { effectiveReviewXp, effectiveSkimAccuracy } from "../formulas";
import { effectiveAiReviewTokenCost } from "../formulas-v1";
import { drawFrom } from "../rng";
import type { GameState } from "../state";
import { reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addSeconds, seconds, tokens, xp } from "../units";
import type { Tokens } from "../units";
import {
  canPlayerSpotBug,
  finalizeReviewedHunk,
  fixHunkLine,
  replaceHunk,
} from "./review-finalize";

export { reviewQueuedHunk } from "./review-queue";
export { reviewStepLine } from "./review-step";

/** Enters tap-to-review mode for a pending editor hunk. */
export function startReviewHunk(state: GameState, hunkId: string): StepResult {
  const hunk = state.editor.hunks.find((item) => item.id === hunkId);
  if (hunk === undefined) return reject(state, "StartReviewHunk", "not_found");
  if (hunk.status !== "pending" || hunk.reviewedByPlayer) {
    return reject(state, "StartReviewHunk", "invalid_stage");
  }
  return {
    state: replaceHunk(state, { ...hunk, status: "reviewing" }),
    events: [{ type: "ReviewStarted", hunkId }],
  };
}

function applyWrongReviewTap(state: GameState, hunk: EditorHunk, lineIndex: number): StepResult {
  const penalty = addSeconds(
    hunk.reviewPenaltySec ?? seconds(0),
    CORE_TUNING.review.wrongTapPenaltySec,
  );
  const penalized = replaceHunk(state, { ...hunk, reviewPenaltySec: penalty });
  const comboReset = breakShipCombo({
    ...penalized,
    stats: { ...penalized.stats, eagleEyeStreak: 0 },
  });
  return {
    state: comboReset.state,
    events: [{ type: "ReviewLineMiss", hunkId: hunk.id, lineIndex }, ...comboReset.events],
  };
}

/** Taps a line inside a pending or reviewing hunk: catches bug on match (Eagle Eye!) or emits ReviewLineMiss. */
export function reviewTapLine(state: GameState, hunkId: string, lineIndex: number): StepResult {
  const hunk = state.editor.hunks.find((item) => item.id === hunkId);
  if (hunk === undefined) return reject(state, "ReviewTapLine", "not_found");
  if ((hunk.status !== "pending" && hunk.status !== "reviewing") || hunk.reviewedByPlayer) {
    return reject(state, "ReviewTapLine", "invalid_stage");
  }
  if (!Number.isInteger(lineIndex) || lineIndex < 0 || lineIndex >= hunk.lines.length) {
    return reject(state, "ReviewTapLine", "invalid_state");
  }
  if (hunk.bug?.lineIndex === lineIndex && canPlayerSpotBug(state, hunk.bug.bugType)) {
    const xpEarned = effectiveReviewXp(state, "eagle_eye");
    const fixedHunk: EditorHunk = {
      ...hunk,
      lines: fixHunkLine(hunk.lines, lineIndex),
      bug: null,
      status: "fixed",
      reviewedByPlayer: true,
    };
    const events: DomainEvent[] = [
      { type: "BugCaught", hunkId, bugType: hunk.bug.bugType, source: "review", xpEarned },
    ];
    return finalizeReviewedHunk(state, fixedHunk, {
      xpEarned,
      caughtBugType: hunk.bug.bugType,
      events,
    });
  }
  return applyWrongReviewTap(state, hunk, lineIndex);
}

/** Marks a reviewing hunk clean; awards clean XP if bug-free, otherwise accepts with bug intact. */
export function reviewMarkClean(state: GameState, hunkId: string): StepResult {
  const hunk = state.editor.hunks.find((item) => item.id === hunkId);
  if (hunk === undefined) return reject(state, "ReviewMarkClean", "not_found");
  if (hunk.status !== "reviewing" || hunk.reviewedByPlayer) {
    return reject(state, "ReviewMarkClean", "invalid_stage");
  }
  const updatedHunk: EditorHunk = { ...hunk, status: "accepted", reviewedByPlayer: true };
  if (hunk.bug === null) {
    const xpEarned = effectiveReviewXp(state, "clean");
    const events: DomainEvent[] = [{ type: "ReviewCompletedClean", hunkId, xpEarned }];
    return finalizeReviewedHunk(state, updatedHunk, { xpEarned, caughtBugType: null, events });
  }
  return finalizeReviewedHunk(state, updatedHunk, {
    xpEarned: xp(0),
    caughtBugType: null,
    events: [],
    resetEagleStreak: true,
  });
}

function acceptMissedSkim(state: GameState, hunk: EditorHunk, tokensSpent?: Tokens): StepResult {
  const missedHunk: EditorHunk = { ...hunk, status: "accepted", reviewedByPlayer: true };
  return finalizeReviewedHunk(state, missedHunk, {
    xpEarned: xp(0),
    caughtBugType: null,
    events: [],
    resetEagleStreak: true,
    ...(tokensSpent !== undefined ? { tokensSpent } : {}),
  });
}

function deductAiReviewTokens(state: GameState, cost: Tokens): GameState {
  if (cost <= 0) return state;
  return {
    ...state,
    currencies: {
      ...state.currencies,
      tokens: tokens(Math.max(0, state.currencies.tokens - cost)),
    },
  };
}

function resolveBuggySkim(
  spent: GameState,
  hunk: EditorHunk,
  spentEventTokens?: Tokens,
): StepResult {
  const bug = hunk.bug;
  if (bug === null || !canPlayerSpotBug(spent, bug.bugType)) {
    return acceptMissedSkim(spent, hunk, spentEventTokens);
  }
  const roll = drawFrom(spent.rng, "review", (rng) => rng.nextChance(effectiveSkimAccuracy(spent)));
  const withRng: GameState = { ...spent, rng: roll.rngState };
  if (!roll.value) return acceptMissedSkim(withRng, hunk, spentEventTokens);

  const xpEarned = effectiveReviewXp(withRng, "skim");
  const fixedHunk: EditorHunk = {
    ...hunk,
    lines: fixHunkLine(hunk.lines, bug.lineIndex),
    bug: null,
    status: "fixed",
    reviewedByPlayer: true,
  };
  const events: DomainEvent[] = [
    { type: "BugCaught", hunkId: hunk.id, bugType: bug.bugType, source: "skim", xpEarned },
  ];
  return finalizeReviewedHunk(withRng, fixedHunk, {
    xpEarned,
    caughtBugType: bug.bugType,
    events,
    ...(spentEventTokens !== undefined ? { tokensSpent: spentEventTokens } : {}),
  });
}

/** Auto-scans a pending or reviewing hunk using AI Code Review (spends effectiveAiReviewTokenCost). */
export function skimHunk(state: GameState, hunkId: string): StepResult {
  const hunk = state.editor.hunks.find((item) => item.id === hunkId);
  if (hunk === undefined) return reject(state, "SkimHunk", "not_found");
  if ((hunk.status !== "pending" && hunk.status !== "reviewing") || hunk.reviewedByPlayer) {
    return reject(state, "SkimHunk", "invalid_stage");
  }
  const cost = effectiveAiReviewTokenCost(state);
  if (state.currencies.tokens < cost) {
    return reject(state, "SkimHunk", "insufficient_tokens");
  }
  const spent = deductAiReviewTokens(state, cost);
  const spentEventTokens = cost > 0 ? cost : undefined;
  if (hunk.bug !== null) return resolveBuggySkim(spent, hunk, spentEventTokens);

  const xpEarned = effectiveReviewXp(spent, "clean");
  const cleanHunk: EditorHunk = { ...hunk, status: "accepted", reviewedByPlayer: true };
  const events: DomainEvent[] = [{ type: "ReviewCompletedClean", hunkId, xpEarned }];
  return finalizeReviewedHunk(spent, cleanHunk, {
    xpEarned,
    caughtBugType: null,
    events,
    ...(spentEventTokens !== undefined ? { tokensSpent: spentEventTokens } : {}),
  });
}
