import type { BugType, QueuedReviewItem } from "../domain-types";
import { checkMilestones } from "../economy/milestones";
import { breakShipCombo, incrementShipCombo } from "../editor/dopamine";
import { advanceChallengeOnReview } from "../events/challenges";
import type { DomainEvent } from "../events";
import { effectiveReviewXp } from "../formulas";
import { eagleEyeCatchBountyDollars } from "../formulas-v1";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addDollars, addXp, xp } from "../units";
import type { Xp } from "../units";

function maybeTriggerFirstBugCaught(state: GameState, bugType: BugType, xpEarned: Xp): StepResult {
  if (state.stats.bugsCaughtByReview !== 1) return { state, events: [] };
  return triggerSquawk(state, { kind: "first_bug_caught" }, { bugType, xp: xpEarned });
}

function purgeBugFromPipelineAndEditor(state: GameState, item: QueuedReviewItem): GameState {
  if (item.bug === null) return state;
  const bugId = item.bug.id;
  return {
    ...state,
    editor: {
      ...state.editor,
      hunks: state.editor.hunks.map((hunk) =>
        hunk.id === item.hunkId && hunk.bug?.id === bugId ? { ...hunk, bug: null } : hunk,
      ),
      pendingPrBugs: state.editor.pendingPrBugs.filter((bug) => bug.id !== bugId),
    },
    pipeline: {
      ...state.pipeline,
      pullRequests: state.pipeline.pullRequests.map((pr) => ({
        ...pr,
        bugs: pr.bugs.filter((bug) => bug.id !== bugId),
      })),
    },
  };
}

function bugStillExistsInPipelineOrEditor(state: GameState, item: QueuedReviewItem): boolean {
  if (item.bug === null) return false;
  const bugId = item.bug.id;
  const inEditor = state.editor.hunks.some(
    (hunk) => hunk.id === item.hunkId && hunk.bug?.id === bugId,
  );
  if (inEditor) return true;
  if (state.editor.pendingPrBugs.some((bug) => bug.id === bugId)) return true;
  return state.pipeline.pullRequests.some((pr) => pr.bugs.some((bug) => bug.id === bugId));
}

function consumeMissedQueueItem(
  state: GameState,
  remainingQueue: readonly QueuedReviewItem[],
): StepResult {
  const broken = breakShipCombo({
    ...state,
    reviewQueue: remainingQueue,
    stats: { ...state.stats, hunksReviewed: state.stats.hunksReviewed + 1, lgtmStreak: 0 },
  });
  return { state: broken.state, events: broken.events };
}

function buildQueueCatchState(
  state: GameState,
  remainingQueue: readonly QueuedReviewItem[],
  xpEarned: Xp,
): GameState {
  const catchBounty = eagleEyeCatchBountyDollars(state);
  const eagleEyeStreak = state.stats.eagleEyeStreak + 1;
  return {
    ...state,
    currencies: {
      ...state.currencies,
      dollars: addDollars(state.currencies.dollars, catchBounty),
      xp: addXp(state.currencies.xp, xpEarned),
    },
    reviewQueue: remainingQueue,
    stats: {
      ...state.stats,
      hunksReviewed: state.stats.hunksReviewed + 1,
      lgtmStreak: 0,
      eagleEyeStreak,
      maxEagleEyeStreak: Math.max(state.stats.maxEagleEyeStreak, eagleEyeStreak),
      bugsCaughtByReview: state.stats.bugsCaughtByReview + 1,
      lifetimeXp: addXp(state.stats.lifetimeXp, xpEarned),
    },
  };
}

function handleQueuedLineTap(
  state: GameState,
  item: QueuedReviewItem,
  lineIndex: number,
): StepResult {
  if (!Number.isInteger(lineIndex) || lineIndex < 0 || lineIndex >= item.lines.length) {
    return reject(state, "ReviewQueuedHunk", "invalid_state");
  }
  const remainingQueue = state.reviewQueue.filter((entry) => entry.id !== item.id);
  if (item.bug?.lineIndex !== lineIndex || !bugStillExistsInPipelineOrEditor(state, item)) {
    return consumeMissedQueueItem(state, remainingQueue);
  }
  const bugType = item.bug.bugType;
  const xpEarned = effectiveReviewXp(state, "queue");
  const comboRes = incrementShipCombo(purgeBugFromPipelineAndEditor(state, item));
  const next = buildQueueCatchState(comboRes.state, remainingQueue, xpEarned);
  const events: DomainEvent[] = [
    { type: "BugCaught", hunkId: item.hunkId, bugType, source: "queue", xpEarned },
    ...comboRes.events,
  ];
  const afterSq = mergeResult(events, maybeTriggerFirstBugCaught(next, bugType, xpEarned));
  const afterChal = mergeResult(
    afterSq.events,
    advanceChallengeOnReview(afterSq.state, true, true),
  );
  return mergeResult(afterChal.events, checkMilestones(afterChal.state));
}

/** Free (0 token) review of an LGTM'd item in the review queue during rate-limit downtime. */
export function reviewQueuedHunk(
  state: GameState,
  itemId: string,
  lineIndex: number | null,
): StepResult {
  const item = state.reviewQueue.find((entry) => entry.id === itemId);
  if (item === undefined) return reject(state, "ReviewQueuedHunk", "not_found");
  if (lineIndex !== null) return handleQueuedLineTap(state, item, lineIndex);

  const cleanXp = item.bug === null ? effectiveReviewXp(state, "clean") : xp(0);
  const next: GameState = {
    ...state,
    currencies: { ...state.currencies, xp: addXp(state.currencies.xp, cleanXp) },
    reviewQueue: state.reviewQueue.filter((entry) => entry.id !== itemId),
    stats: {
      ...state.stats,
      hunksReviewed: state.stats.hunksReviewed + 1,
      lgtmStreak: 0,
      lifetimeXp: addXp(state.stats.lifetimeXp, cleanXp),
    },
  };
  const events: DomainEvent[] =
    item.bug === null
      ? [{ type: "ReviewCompletedClean", hunkId: item.hunkId, xpEarned: cleanXp }]
      : [];
  const afterChal = mergeResult(events, advanceChallengeOnReview(next, false, item.bug === null));
  return mergeResult(afterChal.events, checkMilestones(afterChal.state));
}
