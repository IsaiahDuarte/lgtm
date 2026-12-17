import { BUG_TYPES } from "../content/bugs";
import { CORE_TUNING } from "../content/events";
import type { BugType, CodeLine, EditorHunk } from "../domain-types";
import { checkMilestones } from "../economy/milestones";
import { maybeAutoCommit } from "../editor/commit";
import type { DomainEvent } from "../events";
import { effectiveReviewXp, effectiveSkimAccuracy, hunkAcceptBountyDollars } from "../formulas";
import { effectiveAiReviewTokenCost, hasSeniorPerfReview } from "../formulas-v1";
import { drawFrom } from "../rng";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import {
  addDollars,
  addHunkCount,
  addSeconds,
  addXp,
  hunkCount,
  seconds,
  tokens,
  xp,
} from "../units";
import type { Tokens, Xp } from "../units";

export { reviewQueuedHunk } from "./review-queue";

function fixHunkLine(lines: readonly CodeLine[], lineIndex: number): readonly CodeLine[] {
  return lines.map((line, idx) => {
    if (idx !== lineIndex) return line;
    return {
      lineNumber: line.lineNumber,
      kind: line.fixedKind ?? line.kind,
      text: line.fixedText ?? line.text,
    };
  });
}

function replaceHunk(state: GameState, updated: EditorHunk): GameState {
  return {
    ...state,
    editor: {
      ...state.editor,
      hunks: state.editor.hunks.map((item) => (item.id === updated.id ? updated : item)),
    },
  };
}

function maybeTriggerFirstBugCaught(state: GameState, bugType: BugType, xpEarned: Xp): StepResult {
  if (state.stats.bugsCaughtByReview !== 1) return { state, events: [] };
  return triggerSquawk(state, { kind: "first_bug_caught" }, { bugType, xp: xpEarned });
}

function canPlayerSpotBug(state: GameState, bugType: BugType): boolean {
  if (state.clock.act === 1) return true;
  if (BUG_TYPES[bugType].requiresSeniorReview) return hasSeniorPerfReview(state);
  return true;
}

function nextEagleStreak(current: number, caughtBug: boolean, resetStreak: boolean): number {
  if (caughtBug) return current + 1;
  return resetStreak ? 0 : current;
}

function buildReviewedStats(
  stats: GameState["stats"],
  caughtBug: boolean,
  resetEagleStreak: boolean,
): GameState["stats"] {
  const eagleEyeStreak = nextEagleStreak(stats.eagleEyeStreak, caughtBug, resetEagleStreak);
  return {
    ...stats,
    hunksAccepted: stats.hunksAccepted + 1,
    hunksReviewed: stats.hunksReviewed + 1,
    lgtmStreak: 0,
    eagleEyeStreak,
    maxEagleEyeStreak: Math.max(stats.maxEagleEyeStreak, eagleEyeStreak),
    bugsCaughtByReview: stats.bugsCaughtByReview + (caughtBug ? 1 : 0),
  };
}

function applyReviewedHunkState(
  state: GameState,
  updatedHunk: EditorHunk,
  xpEarned: Xp,
  bountyDollars: ReturnType<typeof hunkAcceptBountyDollars>,
  caughtBug: boolean,
  resetEagleStreak: boolean,
): GameState {
  const replaced = replaceHunk(state, updatedHunk);
  return {
    ...replaced,
    currencies: {
      ...replaced.currencies,
      dollars: addDollars(replaced.currencies.dollars, bountyDollars),
      xp: addXp(replaced.currencies.xp, xpEarned),
    },
    editor: {
      ...replaced.editor,
      hunksAcceptedSinceLastCommit: addHunkCount(
        replaced.editor.hunksAcceptedSinceLastCommit,
        hunkCount(1),
      ),
    },
    stats: buildReviewedStats(replaced.stats, caughtBug, resetEagleStreak),
  };
}

function finalizeReviewedHunk(
  state: GameState,
  updatedHunk: EditorHunk,
  xpEarned: Xp,
  caughtBug: boolean,
  events: readonly DomainEvent[],
  caughtBugType: BugType | null,
  resetEagleStreak = false,
  tokensSpent?: Tokens,
): StepResult {
  const bountyDollars = hunkAcceptBountyDollars(state);
  const next = applyReviewedHunkState(
    state,
    updatedHunk,
    xpEarned,
    bountyDollars,
    caughtBug,
    resetEagleStreak,
  );
  const allEvents: readonly DomainEvent[] = [
    ...events,
    {
      type: "HunkAccepted",
      hunkId: updatedHunk.id,
      viaLgtm: false,
      hadBug: updatedHunk.bug !== null,
      bountyDollars,
      ...(tokensSpent !== undefined ? { tokensSpent } : {}),
    },
  ];
  const afterSq =
    caughtBug && caughtBugType !== null
      ? mergeResult(allEvents, maybeTriggerFirstBugCaught(next, caughtBugType, xpEarned))
      : { state: next, events: allEvents };
  const afterMilestones = mergeResult(afterSq.events, checkMilestones(afterSq.state));
  return mergeResult(afterMilestones.events, maybeAutoCommit(afterMilestones.state));
}

/** Enters tap-to-review mode for a pending editor hunk. */
export function startReviewHunk(state: GameState, hunkId: string): StepResult {
  const hunk = state.editor.hunks.find((item) => item.id === hunkId);
  if (hunk === undefined) return reject(state, "StartReviewHunk", "not_found");
  if (hunk.status !== "pending") return reject(state, "StartReviewHunk", "invalid_stage");
  return {
    state: replaceHunk(state, { ...hunk, status: "reviewing" }),
    events: [{ type: "ReviewStarted", hunkId }],
  };
}

/** Taps a line inside a pending or reviewing hunk: catches bug on match (Eagle Eye!) or emits ReviewLineMiss. */
export function reviewTapLine(state: GameState, hunkId: string, lineIndex: number): StepResult {
  const hunk = state.editor.hunks.find((item) => item.id === hunkId);
  if (hunk === undefined) return reject(state, "ReviewTapLine", "not_found");
  if (hunk.status !== "pending" && hunk.status !== "reviewing") {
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
    return finalizeReviewedHunk(state, fixedHunk, xpEarned, true, events, hunk.bug.bugType);
  }
  const penalty = addSeconds(
    hunk.reviewPenaltySec ?? seconds(0),
    CORE_TUNING.review.wrongTapPenaltySec,
  );
  const penalized = replaceHunk(state, { ...hunk, reviewPenaltySec: penalty });
  return {
    state: { ...penalized, stats: { ...penalized.stats, eagleEyeStreak: 0 } },
    events: [{ type: "ReviewLineMiss", hunkId, lineIndex }],
  };
}

/** Marks a reviewing hunk clean; awards clean XP if bug-free, otherwise accepts with bug intact. */
export function reviewMarkClean(state: GameState, hunkId: string): StepResult {
  const hunk = state.editor.hunks.find((item) => item.id === hunkId);
  if (hunk === undefined) return reject(state, "ReviewMarkClean", "not_found");
  if (hunk.status !== "reviewing") return reject(state, "ReviewMarkClean", "invalid_stage");
  const updatedHunk: EditorHunk = { ...hunk, status: "accepted", reviewedByPlayer: true };
  if (hunk.bug === null) {
    const xpEarned = effectiveReviewXp(state, "clean");
    const events: DomainEvent[] = [{ type: "ReviewCompletedClean", hunkId, xpEarned }];
    return finalizeReviewedHunk(state, updatedHunk, xpEarned, false, events, null);
  }
  return finalizeReviewedHunk(state, updatedHunk, xp(0), false, [], null, true);
}

function acceptMissedSkim(state: GameState, hunk: EditorHunk, tokensSpent?: Tokens): StepResult {
  const missedHunk: EditorHunk = { ...hunk, status: "accepted", reviewedByPlayer: true };
  return finalizeReviewedHunk(state, missedHunk, xp(0), false, [], null, true, tokensSpent);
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
  return finalizeReviewedHunk(
    withRng,
    fixedHunk,
    xpEarned,
    true,
    events,
    bug.bugType,
    false,
    spentEventTokens,
  );
}

/** Auto-scans a pending or reviewing hunk using AI Code Review (spends effectiveAiReviewTokenCost). */
export function skimHunk(state: GameState, hunkId: string): StepResult {
  const hunk = state.editor.hunks.find((item) => item.id === hunkId);
  if (hunk === undefined) return reject(state, "SkimHunk", "not_found");
  if (hunk.status !== "pending" && hunk.status !== "reviewing") {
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
  return finalizeReviewedHunk(
    spent,
    cleanHunk,
    xpEarned,
    false,
    events,
    null,
    false,
    spentEventTokens,
  );
}
