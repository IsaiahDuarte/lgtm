import { CORE_TUNING } from "../content/events";
import type { TicketDef } from "../content/schemas";
import type { ActivePrBlock, EditorHunk, GitCommit, HunkBug } from "../domain-types";
import { checkMilestones } from "../economy/milestones";
import type { DomainEvent } from "../events";
import { effectiveFlowMeterPerCommit, hasUpgradeEffect } from "../formulas";
import { effectiveMaxInFlightPrs } from "../formulas-v1";
import { openPullRequest } from "../pipeline/pipeline";
import { getTicketDef } from "../progression/tickets";
import { drawFrom } from "../rng";
import type { RngState } from "../rng";
import type { GameState } from "../state";
import { mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addHunkCount, hunkCount, ratio } from "../units";

const COMMIT_HASH_MAX = 0xfff_ffff;
const COMMIT_HASH_LEN = 7;
const MAX_GIT_HISTORY = 200;

/** Returns the minimum accepted hunks needed before the next commit can land. */
export function hunksNeededForNextCommit(state: GameState): number {
  const remaining = Math.max(
    1,
    state.sprint.hunksRequiredForTicket - state.sprint.hunksCommittedInTicket,
  );
  return Math.min(CORE_TUNING.commit.hunksPerCommit, remaining);
}

/** Chooses a conventional commit message or a lazy commit message based on player review ratio. */
export function computeCommitMessage(state: GameState, ticket: TicketDef): string {
  const reviewRatio =
    state.stats.hunksAccepted > 0 ? state.stats.hunksReviewed / state.stats.hunksAccepted : 1;
  for (const rule of CORE_TUNING.commit.lazyCommitRules) {
    if (reviewRatio <= rule.maxReviewRatio) {
      return rule.lazyMessage;
    }
  }
  return `${ticket.commitPrefix}: ${ticket.commitSubject}`;
}

function generateCommitHash(rngState: RngState): {
  readonly hash: string;
  readonly rngState: RngState;
} {
  const draw = drawFrom(rngState, "editor", (rng) => rng.nextInt(0, COMMIT_HASH_MAX));
  const hash = draw.value.toString(16).padStart(COMMIT_HASH_LEN, "0");
  return { hash, rngState: draw.rngState };
}

function shouldAutoOpenPr(state: GameState): boolean {
  return (
    state.sprint.hunksCommittedInTicket >= state.sprint.hunksRequiredForTicket &&
    state.pipeline.pullRequests.length < effectiveMaxInFlightPrs(state) &&
    !state.pipeline.pullRequests.some((pr) => pr.ticketId === state.sprint.activeTicketId)
  );
}

/** Maps an editor hunk to its public PR-card block state without leaking hidden bugs. */
export function classifyHunkBlockState(hunk: EditorHunk): ActivePrBlock["state"] {
  if (hunk.status === "fixed" || hunk.autoScannedBugFixed === true) return "bug_caught";
  if (hunk.status === "accepted") {
    return hunk.reviewedByPlayer ? "reviewed_clean" : "accepted_unreviewed";
  }
  return "pending";
}

function partitionCommittedHunks(state: GameState): {
  readonly committed: readonly EditorHunk[];
  readonly remaining: readonly EditorHunk[];
  readonly newBugs: readonly HunkBug[];
  readonly newBlocks: readonly ActivePrBlock[];
} {
  const committed = state.editor.hunks.filter(
    (hunk) => hunk.status === "accepted" || hunk.status === "fixed",
  );
  const remaining = state.editor.hunks.filter(
    (hunk) => hunk.status !== "accepted" && hunk.status !== "fixed",
  );
  const newBugs: readonly HunkBug[] = committed
    .map((hunk) => hunk.bug)
    .filter((bug): bug is HunkBug => bug !== null);
  const newBlocks: readonly ActivePrBlock[] = committed.map((hunk) => ({
    hunkId: hunk.id,
    state: classifyHunkBlockState(hunk),
  }));
  return { committed, remaining, newBugs, newBlocks };
}

function buildCommitEditorState(
  state: GameState,
  remaining: readonly EditorHunk[],
  newBugs: readonly HunkBug[],
  newBlocks: readonly ActivePrBlock[],
  hash: string,
): GameState["editor"] {
  return {
    ...state.editor,
    hunks: remaining,
    hunksAcceptedSinceLastCommit: hunkCount(0),
    commitsSinceLastPr: state.editor.commitsSinceLastPr + 1,
    pendingPrBugs: [...state.editor.pendingPrBugs, ...newBugs],
    pendingPrCommitHashes: [...state.editor.pendingPrCommitHashes, hash],
    pendingPrBlocks: [...state.editor.pendingPrBlocks, ...newBlocks],
  };
}

function nextFlowMeterOnCommit(state: GameState) {
  return state.flow.activeRemainingSec > 0
    ? state.flow.meter
    : ratio(state.flow.meter + effectiveFlowMeterPerCommit(state));
}

function buildCommitState(
  state: GameState,
  activeTicketId: string,
  hash: string,
  rngState: RngState,
  message: string,
): GameState {
  const { committed, remaining, newBugs, newBlocks } = partitionCommittedHunks(state);
  const committedIds = new Set(committed.map((hunk) => hunk.id));
  const commit: GitCommit = {
    hash,
    message,
    ticketId: activeTicketId,
    createdAtSec: state.clock.elapsedSec,
    reviewed: committed.some((hunk) => hunk.reviewedByPlayer),
  };
  const rawCommitted = addHunkCount(
    state.sprint.hunksCommittedInTicket,
    state.editor.hunksAcceptedSinceLastCommit,
  );
  const hunksCommittedInTicket = hunkCount(
    Math.min(state.sprint.hunksRequiredForTicket, rawCommitted),
  );
  return {
    ...state,
    rng: rngState,
    sprint: { ...state.sprint, hunksCommittedInTicket },
    editor: buildCommitEditorState(state, remaining, newBugs, newBlocks, hash),
    reviewQueue: state.reviewQueue.map((item) =>
      committedIds.has(item.hunkId) ? { ...item, commitHash: hash } : item,
    ),
    pipeline: {
      ...state.pipeline,
      gitHistory: [...state.pipeline.gitHistory, commit].slice(-MAX_GIT_HISTORY),
    },
    flow: { ...state.flow, meter: nextFlowMeterOnCommit(state) },
    stats: { ...state.stats, commitsLanded: state.stats.commitsLanded + 1 },
  };
}

/** Commits accepted hunks into git history, fills Flow meter, and auto-opens PR when ticket finishes. */
export function commitHunks(state: GameState): StepResult {
  const activeTicketId = state.sprint.activeTicketId;
  const needed = hunksNeededForNextCommit(state);
  if (
    activeTicketId === null ||
    state.sprint.hunksCommittedInTicket >= state.sprint.hunksRequiredForTicket ||
    state.editor.hunksAcceptedSinceLastCommit < needed
  ) {
    return reject(state, "CommitHunks", "invalid_state");
  }

  const ticket = getTicketDef(activeTicketId);
  const message = computeCommitMessage(state, ticket);
  const hashDraw = generateCommitHash(state.rng);
  const nextState = buildCommitState(
    state,
    activeTicketId,
    hashDraw.hash,
    hashDraw.rngState,
    message,
  );
  const events: DomainEvent[] = [
    { type: "CommitLanded", hash: hashDraw.hash, message, ticketId: activeTicketId },
  ];
  const afterMilestones = mergeResult(events, checkMilestones(nextState));
  if (shouldAutoOpenPr(afterMilestones.state)) {
    return mergeResult(afterMilestones.events, openPullRequest(afterMilestones.state));
  }
  return afterMilestones;
}

/** Triggers commitHunks automatically when Auto Commit is owned and threshold is reached. */
export function maybeAutoCommit(state: GameState): StepResult {
  if (
    !hasUpgradeEffect(state, "auto_commit") ||
    state.sprint.activeTicketId === null ||
    state.sprint.hunksCommittedInTicket >= state.sprint.hunksRequiredForTicket
  ) {
    return { state, events: [] };
  }
  if (state.editor.hunksAcceptedSinceLastCommit < hunksNeededForNextCommit(state)) {
    return { state, events: [] };
  }
  return commitHunks(state);
}
