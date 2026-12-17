import { CORE_TUNING } from "../content/events";
import type { BugType, CodeLine, EditorHunk, QueuedReviewItem } from "../domain-types";
import { checkMilestones } from "../economy/milestones";
import { maybeAutoCommit } from "../editor/commit";
import type { DomainEvent } from "../events";
import { effectiveReviewXp, effectiveSkimAccuracy } from "../formulas";
import { drawFrom } from "../rng";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addHunkCount, addSeconds, addXp, hunkCount, seconds, xp } from "../units";
import type { Xp } from "../units";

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
  if (state.stats.bugsCaughtByReview !== 1) {
    return { state, events: [] };
  }
  return triggerSquawk(state, { kind: "first_bug_caught" }, { bugType, xp: xpEarned });
}

function finalizeReviewedHunk(
  state: GameState,
  updatedHunk: EditorHunk,
  xpEarned: Xp,
  caughtBug: boolean,
  events: readonly DomainEvent[],
  caughtBugType: BugType | null,
): StepResult {
  const replaced = replaceHunk(state, updatedHunk);
  const next: GameState = {
    ...replaced,
    currencies: { ...replaced.currencies, xp: addXp(replaced.currencies.xp, xpEarned) },
    editor: {
      ...replaced.editor,
      hunksAcceptedSinceLastCommit: addHunkCount(
        replaced.editor.hunksAcceptedSinceLastCommit,
        hunkCount(1),
      ),
    },
    stats: {
      ...replaced.stats,
      hunksAccepted: replaced.stats.hunksAccepted + 1,
      hunksReviewed: replaced.stats.hunksReviewed + 1,
      bugsCaughtByReview: replaced.stats.bugsCaughtByReview + (caughtBug ? 1 : 0),
    },
  };
  const sq =
    caughtBug && caughtBugType !== null
      ? maybeTriggerFirstBugCaught(next, caughtBugType, xpEarned)
      : { state: next, events: [] };
  const afterSq = mergeResult(events, sq);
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

/** Taps a line inside a reviewing hunk: catches bug on match (Eagle Eye!) or records a penalty. */
export function reviewTapLine(state: GameState, hunkId: string, lineIndex: number): StepResult {
  const hunk = state.editor.hunks.find((item) => item.id === hunkId);
  if (hunk === undefined) return reject(state, "ReviewTapLine", "not_found");
  if (hunk.status !== "reviewing") return reject(state, "ReviewTapLine", "invalid_stage");
  if (!Number.isInteger(lineIndex) || lineIndex < 0 || lineIndex >= hunk.lines.length) {
    return reject(state, "ReviewTapLine", "invalid_state");
  }

  if (hunk.bug?.lineIndex === lineIndex) {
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
      { type: "HunkAccepted", hunkId, viaLgtm: false, hadBug: false },
    ];
    return finalizeReviewedHunk(state, fixedHunk, xpEarned, true, events, hunk.bug.bugType);
  }

  const penalty = addSeconds(
    hunk.reviewPenaltySec ?? seconds(0),
    CORE_TUNING.review.wrongTapPenaltySec,
  );
  return { state: replaceHunk(state, { ...hunk, reviewPenaltySec: penalty }), events: [] };
}

/** Marks a reviewing hunk clean; awards clean XP if bug-free, otherwise accepts with bug intact. */
export function reviewMarkClean(state: GameState, hunkId: string): StepResult {
  const hunk = state.editor.hunks.find((item) => item.id === hunkId);
  if (hunk === undefined) return reject(state, "ReviewMarkClean", "not_found");
  if (hunk.status !== "reviewing") return reject(state, "ReviewMarkClean", "invalid_stage");

  const updatedHunk: EditorHunk = { ...hunk, status: "accepted", reviewedByPlayer: true };
  if (hunk.bug === null) {
    const xpEarned = effectiveReviewXp(state, "clean");
    const events: DomainEvent[] = [
      { type: "ReviewCompletedClean", hunkId, xpEarned },
      { type: "HunkAccepted", hunkId, viaLgtm: false, hadBug: false },
    ];
    return finalizeReviewedHunk(state, updatedHunk, xpEarned, false, events, null);
  }

  const events: DomainEvent[] = [{ type: "HunkAccepted", hunkId, viaLgtm: false, hadBug: true }];
  return finalizeReviewedHunk(state, updatedHunk, xp(0), false, events, null);
}

/** Auto-scans a pending or reviewing hunk against effectiveSkimAccuracy using the review RNG stream. */
export function skimHunk(state: GameState, hunkId: string): StepResult {
  const hunk = state.editor.hunks.find((item) => item.id === hunkId);
  if (hunk === undefined) return reject(state, "SkimHunk", "not_found");
  if (hunk.status !== "pending" && hunk.status !== "reviewing") {
    return reject(state, "SkimHunk", "invalid_stage");
  }

  if (hunk.bug === null) {
    const xpEarned = effectiveReviewXp(state, "clean");
    const cleanHunk: EditorHunk = { ...hunk, status: "accepted", reviewedByPlayer: true };
    const events: DomainEvent[] = [
      { type: "ReviewCompletedClean", hunkId, xpEarned },
      { type: "HunkAccepted", hunkId, viaLgtm: false, hadBug: false },
    ];
    return finalizeReviewedHunk(state, cleanHunk, xpEarned, false, events, null);
  }

  const accuracy = effectiveSkimAccuracy(state);
  const roll = drawFrom(state.rng, "review", (rng) => rng.nextChance(accuracy));
  const withRng: GameState = { ...state, rng: roll.rngState };
  if (roll.value) {
    const xpEarned = effectiveReviewXp(withRng, "skim");
    const fixedHunk: EditorHunk = {
      ...hunk,
      lines: fixHunkLine(hunk.lines, hunk.bug.lineIndex),
      bug: null,
      status: "fixed",
      reviewedByPlayer: true,
    };
    const events: DomainEvent[] = [
      { type: "BugCaught", hunkId, bugType: hunk.bug.bugType, source: "skim", xpEarned },
      { type: "HunkAccepted", hunkId, viaLgtm: false, hadBug: false },
    ];
    return finalizeReviewedHunk(withRng, fixedHunk, xpEarned, true, events, hunk.bug.bugType);
  }

  const missedHunk: EditorHunk = { ...hunk, status: "accepted", reviewedByPlayer: true };
  const events: DomainEvent[] = [{ type: "HunkAccepted", hunkId, viaLgtm: false, hadBug: true }];
  return finalizeReviewedHunk(withRng, missedHunk, xp(0), false, events, null);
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
    return {
      state: {
        ...state,
        reviewQueue: remainingQueue,
        stats: { ...state.stats, hunksReviewed: state.stats.hunksReviewed + 1 },
      },
      events: [],
    };
  }
  const bugType = item.bug.bugType;
  const xpEarned = effectiveReviewXp(state, "queue");
  const cleaned = purgeBugFromPipelineAndEditor(state, item);
  const next: GameState = {
    ...cleaned,
    currencies: { ...cleaned.currencies, xp: addXp(cleaned.currencies.xp, xpEarned) },
    reviewQueue: remainingQueue,
    stats: {
      ...cleaned.stats,
      hunksReviewed: cleaned.stats.hunksReviewed + 1,
      bugsCaughtByReview: cleaned.stats.bugsCaughtByReview + 1,
    },
  };
  const events: DomainEvent[] = [
    { type: "BugCaught", hunkId: item.hunkId, bugType, source: "queue", xpEarned },
  ];
  const afterSq = mergeResult(events, maybeTriggerFirstBugCaught(next, bugType, xpEarned));
  return mergeResult(afterSq.events, checkMilestones(afterSq.state));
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
    stats: { ...state.stats, hunksReviewed: state.stats.hunksReviewed + 1 },
  };
  const events: DomainEvent[] =
    item.bug === null
      ? [{ type: "ReviewCompletedClean", hunkId: item.hunkId, xpEarned: cleanXp }]
      : [];
  return mergeResult(events, checkMilestones(next));
}
