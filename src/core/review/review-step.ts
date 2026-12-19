import type { EditorHunk, HunkBug } from "../domain-types";
import type { DomainEvent } from "../events";
import { effectiveLinesPerReviewTap, effectiveReviewXp } from "../formulas";
import { effectiveAiReviewTokenCost } from "../formulas-v1";
import type { GameState } from "../state";
import { reject } from "../step-result";
import type { StepResult } from "../step-result";
import { tokens, xp } from "../units";
import type { Tokens } from "../units";
import { advanceCollapsedReviewCursor } from "../v9/risk-tags";
import {
  canPlayerSpotBug,
  finalizeReviewedHunk,
  fixHunkLine,
  replaceHunk,
} from "./review-finalize";

interface PaidStepState {
  readonly state: GameState;
  readonly tokensSpent?: Tokens;
}

function chargeReviewOnce(state: GameState, hunk: EditorHunk): PaidStepState | null {
  if (hunk.reviewPaid === true) return { state };
  const cost = effectiveAiReviewTokenCost(state);
  if (state.currencies.tokens < cost) return null;
  if (cost <= 0) return { state };
  const next: GameState = {
    ...state,
    currencies: {
      ...state.currencies,
      tokens: tokens(Math.max(0, state.currencies.tokens - cost)),
    },
  };
  return { state: next, tokensSpent: cost };
}

function resolveCaughtBugStep(
  state: GameState,
  hunk: EditorHunk,
  bug: HunkBug,
  nextLines: number,
  prefixEvents: readonly DomainEvent[],
  tokensSpent?: Tokens,
): StepResult {
  const xpEarned = effectiveReviewXp(state, "eagle_eye");
  const fixedHunk: EditorHunk = {
    ...hunk,
    lines: fixHunkLine(hunk.lines, bug.lineIndex),
    bug: null,
    status: "fixed",
    reviewedByPlayer: true,
    reviewedLines: nextLines,
    reviewPaid: true,
  };
  const events: DomainEvent[] = [
    ...prefixEvents,
    { type: "BugCaught", hunkId: hunk.id, bugType: bug.bugType, source: "review", xpEarned },
  ];
  return finalizeReviewedHunk(state, fixedHunk, {
    xpEarned,
    caughtBugType: bug.bugType,
    events,
    ...(tokensSpent !== undefined ? { tokensSpent } : {}),
  });
}

function resolveCompletedStep(
  state: GameState,
  hunk: EditorHunk,
  prefixEvents: readonly DomainEvent[],
  tokensSpent?: Tokens,
): StepResult {
  const updatedHunk: EditorHunk = {
    ...hunk,
    status: "accepted",
    reviewedByPlayer: true,
    reviewedLines: hunk.lines.length,
    reviewPaid: true,
  };
  if (hunk.bug === null) {
    const xpEarned = effectiveReviewXp(state, "clean");
    const events: DomainEvent[] = [
      ...prefixEvents,
      { type: "ReviewCompletedClean", hunkId: hunk.id, xpEarned },
    ];
    return finalizeReviewedHunk(state, updatedHunk, {
      xpEarned,
      caughtBugType: null,
      events,
      ...(tokensSpent !== undefined ? { tokensSpent } : {}),
    });
  }
  return finalizeReviewedHunk(state, updatedHunk, {
    xpEarned: xp(0),
    caughtBugType: null,
    events: prefixEvents,
    resetEagleStreak: true,
    ...(tokensSpent !== undefined ? { tokensSpent } : {}),
  });
}

function buildSteppedLineResult(
  state: GameState,
  hunk: EditorHunk,
  nextLines: number,
  reportedReviewed: number,
  reportedTotal: number,
  prefixEvents: readonly DomainEvent[],
  tokensSpent?: Tokens,
): StepResult {
  const steppedHunk: EditorHunk = {
    ...hunk,
    status: "reviewing",
    reviewedLines: nextLines,
    reviewPaid: true,
  };
  const checkedEvent: DomainEvent = {
    type: "ReviewLineChecked",
    hunkId: hunk.id,
    reviewedLines: reportedReviewed,
    totalLines: reportedTotal,
    ...(tokensSpent !== undefined ? { tokensSpent } : {}),
  };
  return { state: replaceHunk(state, steppedHunk), events: [...prefixEvents, checkedEvent] };
}

/**
 * Inspects the next slice of lines in a pending/reviewing hunk (`1 ◆` paid once on first step).
 * Auto-catches any spottable bug crossed by the slice, or completes the hunk on the final line.
 */
export function reviewStepLine(state: GameState, hunkId: string): StepResult {
  const hunk = state.editor.hunks.find((item) => item.id === hunkId);
  if (hunk === undefined) return reject(state, "ReviewStepLine", "not_found");
  if ((hunk.status !== "pending" && hunk.status !== "reviewing") || hunk.reviewedByPlayer) {
    return reject(state, "ReviewStepLine", "invalid_stage");
  }
  const paid = chargeReviewOnce(state, hunk);
  if (paid === null) return reject(state, "ReviewStepLine", "insufficient_tokens");

  const prevLines = Math.max(0, Math.min(hunk.lines.length, hunk.reviewedLines ?? 0));
  const stepSize = effectiveLinesPerReviewTap(paid.state);
  const useCollapsed = hunk.riskTag !== undefined && paid.state.v9.collapsedBoilerplateReview;
  const collapsed = useCollapsed ? advanceCollapsedReviewCursor(hunk, prevLines, stepSize) : null;
  const nextLines =
    collapsed !== null ? collapsed.nextLines : Math.min(hunk.lines.length, prevLines + stepSize);
  const prefixEvents: DomainEvent[] =
    hunk.status === "pending" ? [{ type: "ReviewStarted", hunkId }] : [];

  const bug = hunk.bug;
  if (
    bug !== null &&
    bug.lineIndex >= prevLines &&
    bug.lineIndex < nextLines &&
    canPlayerSpotBug(paid.state, bug.bugType)
  ) {
    return resolveCaughtBugStep(paid.state, hunk, bug, nextLines, prefixEvents, paid.tokensSpent);
  }
  if (nextLines >= hunk.lines.length || collapsed?.isComplete === true) {
    return resolveCompletedStep(paid.state, hunk, prefixEvents, paid.tokensSpent);
  }
  return buildSteppedLineResult(
    paid.state,
    hunk,
    nextLines,
    collapsed !== null ? collapsed.reviewedCount : nextLines,
    collapsed !== null ? collapsed.totalReviewable : hunk.lines.length,
    prefixEvents,
    paid.tokensSpent,
  );
}
