import { assertNever } from "../assert";
import { CORE_TUNING } from "../content/events";
import type { PipelineStage, PullRequest } from "../domain-types";
import { checkMilestones } from "../economy/milestones";
import type { DomainEvent } from "../events";
import { hasUpgradeEffect } from "../formulas";
import { effectiveMaxInFlightPrs } from "../formulas-v1";
import { getTicketDef } from "../progression/tickets";
import type { GameState } from "../state";
import { allocateEntityId, mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { seconds } from "../units";
import type { Seconds } from "../units";
import { bouncePr, replacePr } from "./bounce";
import {
  doesPriyaSkipBoilerplatePr,
  evaluateCiStage,
  evaluateReviewStage,
  initialPrStageFor,
  reviewDurationFor,
  selectPrReviewer,
} from "./ci-checks";
import { advanceSprintOnPrOpen, shipPullRequest } from "./ship";

export { fixBouncedPr } from "./bounce";

function stageEnteredEvent(pr: PullRequest, stage: PipelineStage): DomainEvent {
  return {
    type: "PrStageEntered",
    prId: pr.id,
    ticketNumber: getTicketDef(pr.ticketId).number,
    stage,
  };
}

function completeCiStage(state: GameState, pr: PullRequest): StepResult {
  const check = evaluateCiStage(state, pr);
  const withRng: GameState = { ...state, rng: check.rngState };
  if (check.caughtBy !== null && (check.bounceBugType !== null || check.isFlaky)) {
    return bouncePr(withRng, pr, check.bounceBugType, check.caughtBy, check.isFlaky);
  }
  const skipBoilerplate =
    pr.reviewer === "priya" && doesPriyaSkipBoilerplatePr(withRng, pr.ticketId);
  const duration = reviewDurationFor(skipBoilerplate ? "none" : pr.reviewer);
  const nextPr: PullRequest = {
    ...pr,
    stage: "review",
    ciChecksPassed: pr.ciChecksTotal,
    stageDurationSec: duration,
    stageRemainingSec: duration,
  };
  return {
    state: replacePr(withRng, nextPr),
    events: [
      { type: "PrAdvanced", prId: pr.id, from: "ci", to: "review" },
      stageEnteredEvent(nextPr, "review"),
    ],
  };
}

function completeReviewStage(state: GameState, pr: PullRequest): StepResult {
  const check = evaluateReviewStage(state, pr);
  const withRng: GameState = { ...state, rng: check.rngState };
  if (check.bounceBugType !== null && check.caughtBy !== null) {
    return bouncePr(withRng, pr, check.bounceBugType, check.caughtBy, false);
  }
  const autoMerge = hasUpgradeEffect(withRng, "auto_merge");
  const nextPr: PullRequest = {
    ...pr,
    stage: "merge",
    status: autoMerge ? "active" : "waiting_manual",
    stageDurationSec: CORE_TUNING.pipeline.mergeStageDurationSec,
    stageRemainingSec: CORE_TUNING.pipeline.mergeStageDurationSec,
  };
  return {
    state: replacePr(withRng, nextPr),
    events: [
      { type: "PrAdvanced", prId: pr.id, from: "review", to: "merge" },
      stageEnteredEvent(nextPr, "merge"),
    ],
  };
}

function completeMergeStage(state: GameState, pr: PullRequest): StepResult {
  const autoDeploy = hasUpgradeEffect(state, "auto_deploy");
  const nextPr: PullRequest = {
    ...pr,
    stage: "deploy",
    status: autoDeploy ? "active" : "waiting_manual",
    stageDurationSec: CORE_TUNING.pipeline.deployStageDurationSec,
    stageRemainingSec: CORE_TUNING.pipeline.deployStageDurationSec,
  };
  const mergedState: GameState = {
    ...replacePr(state, nextPr),
    stats: { ...state.stats, prsMerged: state.stats.prsMerged + 1 },
  };
  return mergeResult(
    [
      { type: "PrAdvanced", prId: pr.id, from: "merge", to: "deploy" },
      stageEnteredEvent(nextPr, "deploy"),
    ],
    checkMilestones(mergedState),
  );
}

function canOpenWaitingPr(state: GameState): boolean {
  return (
    state.sprint.activeTicketId !== null &&
    state.sprint.hunksCommittedInTicket >= state.sprint.hunksRequiredForTicket &&
    state.pipeline.pullRequests.length < effectiveMaxInFlightPrs(state)
  );
}

function completePrStage(state: GameState, pr: PullRequest): StepResult {
  switch (pr.stage) {
    case "ci":
      return completeCiStage(state, pr);
    case "review":
      return completeReviewStage(state, pr);
    case "merge":
      return completeMergeStage(state, pr);
    case "deploy": {
      const shipped = shipPullRequest(state, pr);
      if (canOpenWaitingPr(shipped.state)) {
        return mergeResult(shipped.events, openPullRequest(shipped.state));
      }
      return shipped;
    }
    default:
      return assertNever(pr.stage);
  }
}

function createPullRequestEntity(id: string, state: GameState, ticketId: string): PullRequest {
  const reviewer = selectPrReviewer(state);
  const initial = initialPrStageFor(state, reviewer);
  return {
    id,
    ticketId,
    commitHashes: state.editor.pendingPrCommitHashes,
    stage: initial.stage,
    stageDurationSec: initial.durationSec,
    stageRemainingSec: initial.durationSec,
    status: "active",
    ciChecksPassed: initial.ciChecksPassed,
    ciChecksTotal: CORE_TUNING.pipeline.ciChecksCount,
    bugs: state.editor.pendingPrBugs,
    reviewer,
    bounce: null,
  };
}

/** Opens a new Pull Request for the active ticket and immediately advances sprint to the next ticket. */
export function openPullRequest(state: GameState): StepResult {
  const activeTicketId = state.sprint.activeTicketId;
  if (
    activeTicketId === null ||
    state.sprint.hunksCommittedInTicket < state.sprint.hunksRequiredForTicket
  ) {
    return reject(state, "OpenPullRequest", "invalid_state");
  }
  if (state.pipeline.pullRequests.length >= effectiveMaxInFlightPrs(state)) {
    return reject(state, "OpenPullRequest", "already_active");
  }
  const alloc = allocateEntityId(state, "pr");
  const pr = createPullRequestEntity(alloc.id, state, activeTicketId);
  const linkedQueue = alloc.state.reviewQueue.map((item) =>
    item.prId === null && item.ticketId === activeTicketId ? { ...item, prId: pr.id } : item,
  );
  return {
    state: {
      ...alloc.state,
      sprint: advanceSprintOnPrOpen(alloc.state),
      editor: {
        ...alloc.state.editor,
        commitsSinceLastPr: 0,
        pendingPrBugs: [],
        pendingPrCommitHashes: [],
        pendingPrBlocks: [],
      },
      reviewQueue: linkedQueue,
      pipeline: {
        ...alloc.state.pipeline,
        pullRequests: [...alloc.state.pipeline.pullRequests, pr],
      },
    },
    events: [
      { type: "PrOpened", prId: pr.id, ticketId: activeTicketId },
      stageEnteredEvent(pr, pr.stage),
    ],
  };
}

/** Advances all active PR cards on the conveyor during Tick (freezing any PR in a Vibe Check roll). */
export function tickPipeline(state: GameState, dt: Seconds): StepResult {
  let current = state;
  const events: DomainEvent[] = [];
  const prIds = state.pipeline.pullRequests.map((pr) => pr.id);
  const frozenPrId = state.v6.vibe.pending?.prId ?? null;

  for (const prId of prIds) {
    const pr = current.pipeline.pullRequests.find((item) => item.id === prId);
    if (pr?.status !== "active" || pr.id === frozenPrId) continue;

    const remaining = seconds(Math.max(0, pr.stageRemainingSec - dt));
    if (remaining > 0) {
      const elapsedRatio = 1 - remaining / Math.max(1, pr.stageDurationSec);
      const ciChecksPassed =
        pr.stage === "ci"
          ? Math.min(pr.ciChecksTotal, Math.floor(elapsedRatio * pr.ciChecksTotal))
          : pr.ciChecksPassed;
      current = replacePr(current, { ...pr, stageRemainingSec: remaining, ciChecksPassed });
      continue;
    }

    const done = completePrStage(current, { ...pr, stageRemainingSec: seconds(0) });
    current = done.state;
    events.push(...done.events);
  }

  return { state: current, events };
}

/** Manually advances a waiting PR in the merge or deploy stage. */
export function manualAdvancePr(state: GameState, prId: string): StepResult {
  const pr = state.pipeline.pullRequests.find((item) => item.id === prId);
  if (pr === undefined) return reject(state, "ManualAdvancePr", "not_found");
  if (pr.stage !== "merge" && pr.stage !== "deploy") {
    return reject(state, "ManualAdvancePr", "invalid_stage");
  }
  if (pr.status !== "waiting_manual") {
    return reject(state, "ManualAdvancePr", "invalid_state");
  }
  return completePrStage(state, pr);
}
