import { assertNever } from "../assert";
import { CORE_TUNING } from "../content/events";
import type { BugCatcher, BugType, HunkBug, PullRequest } from "../domain-types";
import { checkMilestones } from "../economy/milestones";
import type { DomainEvent } from "../events";
import { hasUpgradeEffect } from "../formulas";
import { effectiveMaxInFlightPrs } from "../formulas-v1";
import { getTicketDef } from "../progression/tickets";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { allocateEntityId, mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { seconds, tokens } from "../units";
import type { Seconds } from "../units";
import {
  evaluateCiStage,
  evaluateReviewStage,
  initialPrStageFor,
  reviewDurationFor,
  selectPrReviewer,
} from "./ci-checks";
import { advanceSprintOnPrOpen, shipPullRequest } from "./ship";

const FIRST_BOUNCE_BEAT_ID = "first_pr_bounced_seen";

function replacePr(state: GameState, updated: PullRequest): GameState {
  return {
    ...state,
    pipeline: {
      ...state.pipeline,
      pullRequests: state.pipeline.pullRequests.map((item) =>
        item.id === updated.id ? updated : item,
      ),
    },
  };
}

function bouncePr(
  state: GameState,
  pr: PullRequest,
  bugType: BugType | null,
  caughtBy: BugCatcher,
  isFlaky: boolean,
): StepResult {
  const bouncedPr: PullRequest = {
    ...pr,
    status: "bounced",
    stageRemainingSec: seconds(0),
    bounce: { bugType, caughtBy, isFlaky },
  };
  let next = replacePr(state, bouncedPr);
  if (caughtBy === "ci" && !isFlaky) {
    next = { ...next, stats: { ...next.stats, bugsCaughtByCi: next.stats.bugsCaughtByCi + 1 } };
  }
  const events: DomainEvent[] = [{ type: "PrBounced", prId: pr.id, bugType, caughtBy, isFlaky }];
  if (!isFlaky && bugType !== null && !next.story.firedBeatIds.includes(FIRST_BOUNCE_BEAT_ID)) {
    next = {
      ...next,
      story: { ...next.story, firedBeatIds: [...next.story.firedBeatIds, FIRST_BOUNCE_BEAT_ID] },
    };
    const sq = triggerSquawk(
      next,
      { kind: "first_pr_bounced" },
      { bugType, ticketTitle: getTicketDef(pr.ticketId).title },
    );
    next = sq.state;
    events.push(...sq.events);
  }
  return mergeResult(events, checkMilestones(next));
}

function completeCiStage(state: GameState, pr: PullRequest): StepResult {
  const check = evaluateCiStage(state, pr);
  const withRng: GameState = { ...state, rng: check.rngState };
  if (check.caughtBy !== null && (check.bounceBugType !== null || check.isFlaky)) {
    return bouncePr(withRng, pr, check.bounceBugType, check.caughtBy, check.isFlaky);
  }
  const duration = reviewDurationFor(pr.reviewer);
  const nextPr: PullRequest = {
    ...pr,
    stage: "review",
    ciChecksPassed: pr.ciChecksTotal,
    stageDurationSec: duration,
    stageRemainingSec: duration,
  };
  return {
    state: replacePr(withRng, nextPr),
    events: [{ type: "PrAdvanced", prId: pr.id, from: "ci", to: "review" }],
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
    events: [{ type: "PrAdvanced", prId: pr.id, from: "review", to: "merge" }],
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
    [{ type: "PrAdvanced", prId: pr.id, from: "merge", to: "deploy" }],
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
      },
      reviewQueue: linkedQueue,
      pipeline: {
        ...alloc.state.pipeline,
        pullRequests: [...alloc.state.pipeline.pullRequests, pr],
      },
    },
    events: [{ type: "PrOpened", prId: pr.id, ticketId: activeTicketId }],
  };
}

/** Advances all active PR cards on the conveyor during Tick. */
export function tickPipeline(state: GameState, dt: Seconds): StepResult {
  let current = state;
  const events: DomainEvent[] = [];
  const prIds = state.pipeline.pullRequests.map((pr) => pr.id);

  for (const prId of prIds) {
    const pr = current.pipeline.pullRequests.find((item) => item.id === prId);
    if (pr?.status !== "active") continue;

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

function removeOneMatchingBug(bugs: readonly HunkBug[], bugType: BugType): readonly HunkBug[] {
  const idx = bugs.findIndex((bug) => bug.bugType === bugType);
  if (idx < 0) return bugs;
  return [...bugs.slice(0, idx), ...bugs.slice(idx + 1)];
}

/** Spends tokens to fix a bounced PR (removing a bug only when !isFlaky) and restarts CI. */
export function fixBouncedPr(state: GameState, prId: string): StepResult {
  const pr = state.pipeline.pullRequests.find((item) => item.id === prId);
  if (pr === undefined) return reject(state, "FixBouncedPr", "not_found");
  if (pr.status !== "bounced" || pr.bounce === null) {
    return reject(state, "FixBouncedPr", "invalid_state");
  }
  const cost = CORE_TUNING.pipeline.bouncedPrFixTokenCost;
  if (state.currencies.tokens < cost) {
    return reject(state, "FixBouncedPr", "insufficient_tokens");
  }

  const nextBugs =
    !pr.bounce.isFlaky && pr.bounce.bugType !== null
      ? removeOneMatchingBug(pr.bugs, pr.bounce.bugType)
      : pr.bugs;
  const fixedPr: PullRequest = {
    ...pr,
    stage: "ci",
    status: "active",
    stageDurationSec: CORE_TUNING.pipeline.ciStageDurationSec,
    stageRemainingSec: CORE_TUNING.pipeline.ciStageDurationSec,
    ciChecksPassed: 0,
    bugs: nextBugs,
    bounce: null,
  };
  return {
    state: {
      ...replacePr(state, fixedPr),
      currencies: {
        ...state.currencies,
        tokens: tokens(Math.max(0, state.currencies.tokens - cost)),
      },
    },
    events: [],
  };
}
