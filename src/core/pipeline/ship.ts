import { assertNever } from "../assert";
import { BUG_TYPES } from "../content/bugs";
import { resolveTicketProductFeature } from "../content/product-features";
import type { BugType, LatentBug, PullRequest, TicketId } from "../domain-types";
import { syncAvailableModels, syncDerivedEconomy } from "../economy/income";
import { checkMilestones } from "../economy/milestones";
import { advanceChallengeOnPrShipped } from "../events/challenges";
import type { DomainEvent } from "../events";
import { effectiveShipRewards } from "../formulas-v1";
import type { EffectiveShipRewards } from "../formulas-v1";
import { checkActProgression } from "../progression/acts";
import { getTicketDef, makeBugTicketId, makeFillerTicketId } from "../progression/tickets";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { allocateEntityId, mergeResult } from "../step-result";
import type { StepResult } from "../step-result";
import { addArr, addUsers, addXp, hunkCount, ratio } from "../units";
import type { Ratio } from "../units";

/** Advances sprint backlog to the next ticket when a Pull Request opens (generating filler if needed). */
export function advanceSprintOnPrOpen(state: GameState): GameState["sprint"] {
  const nextIndex = state.sprint.backlogIndex + 1;
  let backlogOrder = state.sprint.backlogOrder;
  let nextTicketId = backlogOrder[nextIndex];
  if (nextTicketId === undefined) {
    const fillerNum = nextIndex - backlogOrder.length + 1 + state.sprint.backlogIndex;
    nextTicketId = makeFillerTicketId(fillerNum, state.clock.act);
    backlogOrder = [...backlogOrder, nextTicketId];
  }
  const nextTicket = getTicketDef(nextTicketId);
  return {
    ...state.sprint,
    activeTicketId: nextTicket.id,
    hunksCommittedInTicket: hunkCount(0),
    hunksRequiredForTicket: nextTicket.hunksRequired,
    backlogOrder,
    backlogIndex: nextIndex,
  };
}

interface EscapeProcessResult {
  readonly state: GameState;
  readonly escapedBugCount: number;
  readonly firstEscapedBugType: BugType | null;
}

interface EscapeAccumulator {
  state: GameState;
  readonly newLatent: LatentBug[];
  readonly insertedTickets: TicketId[];
  addedDebt: number;
  escapedBugCount: number;
  firstEscapedBugType: BugType | null;
}

function recordSingleEscape(
  acc: EscapeAccumulator,
  bug: PullRequest["bugs"][number],
  ticketId: TicketId,
): void {
  const def = BUG_TYPES[bug.bugType];
  const escape = def.escape;
  switch (escape.kind) {
    case "never_ships":
      return;
    case "coverage_debt":
      acc.addedDebt += def.dropsCoverageOnEscape;
      break;
    case "bug_ticket": {
      const alloc = allocateEntityId(acc.state, "bugticket");
      acc.state = alloc.state;
      acc.insertedTickets.push(makeBugTicketId(acc.state.nextEntitySeq - 1, acc.state.clock.act));
      break;
    }
    case "latent_incident":
    case "threshold_incident":
      acc.newLatent.push({
        id: bug.id,
        bugType: bug.bugType,
        severity: bug.severity,
        ticketId,
        introducedAtSec: acc.state.clock.elapsedSec,
      });
      break;
    default:
      assertNever(escape);
  }
  acc.escapedBugCount += 1;
  acc.firstEscapedBugType ??= bug.bugType;
}

function applyBugEscapes(state: GameState, pr: PullRequest): EscapeProcessResult {
  const acc: EscapeAccumulator = {
    state,
    newLatent: [],
    insertedTickets: [],
    addedDebt: 0,
    escapedBugCount: 0,
    firstEscapedBugType: null,
  };
  for (const bug of pr.bugs) {
    recordSingleEscape(acc, bug, pr.ticketId);
  }
  const backlogOrder =
    acc.insertedTickets.length === 0
      ? acc.state.sprint.backlogOrder
      : [
          ...acc.state.sprint.backlogOrder.slice(0, acc.state.sprint.backlogIndex + 1),
          ...acc.insertedTickets,
          ...acc.state.sprint.backlogOrder.slice(acc.state.sprint.backlogIndex + 1),
        ];
  const nextDebt: Ratio = ratio(acc.state.prod.coverageDebt + acc.addedDebt);
  return {
    state: {
      ...acc.state,
      sprint: { ...acc.state.sprint, backlogOrder },
      prod: {
        ...acc.state.prod,
        latentBugs: [...acc.state.prod.latentBugs, ...acc.newLatent],
        coverageDebt: nextDebt,
      },
    },
    escapedBugCount: acc.escapedBugCount,
    firstEscapedBugType: acc.firstEscapedBugType,
  };
}

function emitDeploySquawk(
  state: GameState,
  ticketTitle: string,
  ticketsShipped: number,
  firstEscapedBugType: BugType | null,
  isFridayDeploy: boolean,
): StepResult {
  let current = state;
  const events: DomainEvent[] = [];
  if (ticketsShipped === 1) {
    const firstSq = triggerSquawk(current, { kind: "first_ship" });
    current = firstSq.state;
    events.push(...firstSq.events);
  }
  const version = `v${String(current.clock.act)}.${String(ticketsShipped)}.0`;
  if (isFridayDeploy) {
    const fridaySq = triggerSquawk(current, { kind: "friday_deploy" }, { version });
    current = fridaySq.state;
    events.push(...fridaySq.events);
  }
  const deployVars = { ticketTitle, version, users: current.product.users };
  const deployTrigger =
    firstEscapedBugType !== null
      ? ({ kind: "deploy_buggy", bugType: firstEscapedBugType } as const)
      : ({ kind: "deploy_clean" } as const);
  const deploySq = triggerSquawk(current, deployTrigger, deployVars);
  return { state: deploySq.state, events: [...events, ...deploySq.events] };
}

function wasPrReviewedByPlayer(state: GameState, pr: PullRequest): boolean {
  if (pr.commitHashes.length === 0) return false;
  const hashes = new Set(pr.commitHashes);
  return state.pipeline.gitHistory.some((commit) => hashes.has(commit.hash) && commit.reviewed);
}

function buildShipStats(
  state: GameState,
  pr: PullRequest,
  rewards: EffectiveShipRewards,
  escapedBugCount: number,
): GameState["stats"] {
  const cleanShipStreak = escapedBugCount === 0 ? state.stats.cleanShipStreak + 1 : 0;
  const buggyUnreviewed = escapedBugCount > 0 && !wasPrReviewedByPlayer(state, pr);
  return {
    ...state.stats,
    ticketsShipped: state.stats.ticketsShipped + 1,
    careerTicketsShipped: state.stats.careerTicketsShipped + 1,
    bugsShipped: state.stats.bugsShipped + escapedBugCount,
    cleanShipStreak,
    maxCleanShipStreak: Math.max(state.stats.maxCleanShipStreak, cleanShipStreak),
    buggyPrsShippedUnreviewed: state.stats.buggyPrsShippedUnreviewed + (buggyUnreviewed ? 1 : 0),
    fridayDeploysShipped: state.stats.fridayDeploysShipped + (rewards.isFridayDeploy ? 1 : 0),
    lifetimeXp: addXp(state.stats.lifetimeXp, rewards.xpGained),
  };
}

function applyShipRewards(
  state: GameState,
  pr: PullRequest,
  rewards: EffectiveShipRewards,
  escapedBugCount: number,
): GameState {
  return syncDerivedEconomy({
    ...state,
    currencies: { ...state.currencies, xp: addXp(state.currencies.xp, rewards.xpGained) },
    product: {
      ...state.product,
      users: addUsers(state.product.users, rewards.usersGained),
      arr: addArr(state.product.arr, rewards.arrGained),
    },
    prestige: {
      ...state.prestige,
      lifetimeArr: addArr(state.prestige.lifetimeArr, rewards.arrGained),
    },
    sprint: {
      ...state.sprint,
      ticketsCompleted: state.sprint.ticketsCompleted + 1,
      shippedTicketIds: [...state.sprint.shippedTicketIds, pr.ticketId],
    },
    pipeline: {
      ...state.pipeline,
      pullRequests: state.pipeline.pullRequests.filter((item) => item.id !== pr.id),
    },
    reviewQueue: state.reviewQueue.filter((item) => item.prId !== pr.id),
    tutorial: state.tutorial.introCompleted
      ? state.tutorial
      : { ...state.tutorial, introCompleted: true },
    stats: buildShipStats(state, pr, rewards, escapedBugCount),
  });
}

function buildProductFeatureEvent(
  state: GameState,
  ticket: ReturnType<typeof getTicketDef>,
): DomainEvent | null {
  const feature = resolveTicketProductFeature(ticket);
  if (feature === null) return null;
  const alreadyShipped = state.sprint.shippedTicketIds.some(
    (id) => resolveTicketProductFeature(getTicketDef(id))?.featureId === feature.featureId,
  );
  if (alreadyShipped) return null;
  return {
    type: "ProductFeatureShipped",
    featureId: feature.featureId,
    label: feature.label,
    ticketNumber: feature.ticketNumber,
  };
}

/** Ships a deployed Pull Request: awards users/ARR/XP, handles escaped bugs, and records shipment. */
export function shipPullRequest(state: GameState, pr: PullRequest): StepResult {
  const ticket = getTicketDef(pr.ticketId);
  const rewards = effectiveShipRewards(state, ticket);
  const escaped = applyBugEscapes(state, pr);
  const rewarded = applyShipRewards(escaped.state, pr, rewards, escaped.escapedBugCount);
  const events: DomainEvent[] = [
    {
      type: "TicketShipped",
      ticketId: pr.ticketId,
      prId: pr.id,
      usersGained: rewards.usersGained,
      arrGained: rewards.arrGained,
      escapedBugCount: escaped.escapedBugCount,
    },
    { type: "PrStageEntered", prId: pr.id, ticketNumber: ticket.number, stage: "prod" },
  ];
  const featureEvent = buildProductFeatureEvent(state, ticket);
  if (featureEvent !== null) events.push(featureEvent);
  const modelsRes = mergeResult(events, syncAvailableModels(rewarded));
  const squawkRes = mergeResult(
    modelsRes.events,
    emitDeploySquawk(
      modelsRes.state,
      ticket.title,
      modelsRes.state.stats.ticketsShipped,
      escaped.firstEscapedBugType,
      rewards.isFridayDeploy,
    ),
  );
  const challengeRes = mergeResult(
    squawkRes.events,
    advanceChallengeOnPrShipped(squawkRes.state, escaped.escapedBugCount),
  );
  const milestonesRes = mergeResult(challengeRes.events, checkMilestones(challengeRes.state));
  return mergeResult(milestonesRes.events, checkActProgression(milestonesRes.state));
}
