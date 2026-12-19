import { resolveTicketProductFeature } from "../content/product-features";
import type { BugType, PullRequest, TicketId } from "../domain-types";
import { syncAvailableModels, syncDerivedEconomy } from "../economy/income";
import { checkMilestones } from "../economy/milestones";
import { breakShipCombo, maybeRollCleanShipJackpot } from "../editor/dopamine";
import { advanceChallengeOnPrShipped } from "../events/challenges";
import type { DomainEvent } from "../events";
import { effectiveShipRewards, layoffBlitzBonusDollars } from "../formulas-v1";
import type { EffectiveShipRewards } from "../formulas-v1";
import { checkActProgression } from "../progression/acts";
import { getTicketDef, makeFillerTicketId } from "../progression/tickets";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { mergeResult } from "../step-result";
import type { StepResult } from "../step-result";
import { addArr, addDollars, addUsers, addXp, dollars, hunkCount } from "../units";
import { applyBugEscapes } from "./ship-escapes";
import type { EscapeProcessResult } from "./ship-escapes";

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

function nextStoryOnShip(
  state: GameState,
  inBlitz: boolean,
  isFiller: boolean,
): GameState["story"] {
  if (!inBlitz || !isFiller || state.clock.act !== 2) return state.story;
  return { ...state.story, layoffBlitzTicketsShipped: state.story.layoffBlitzTicketsShipped + 1 };
}

function nextShipProduct(state: GameState, rewards: EffectiveShipRewards): GameState["product"] {
  return {
    ...state.product,
    users: addUsers(state.product.users, rewards.usersGained),
    arr: addArr(state.product.arr, rewards.arrGained),
  };
}

function applyShipRewards(
  state: GameState,
  pr: PullRequest,
  rewards: EffectiveShipRewards,
  escapedBugCount: number,
  isFiller: boolean,
): GameState {
  const inBlitz = state.events.layoffBlitzRemainingSec > 0;
  const blitzDollars = inBlitz ? layoffBlitzBonusDollars(state) : dollars(0);
  const tutorial = state.tutorial.introCompleted
    ? state.tutorial
    : { ...state.tutorial, introCompleted: true };
  return syncDerivedEconomy({
    ...state,
    currencies: {
      ...state.currencies,
      dollars: addDollars(state.currencies.dollars, blitzDollars),
      xp: addXp(state.currencies.xp, rewards.xpGained),
    },
    product: nextShipProduct(state, rewards),
    prestige: {
      ...state.prestige,
      lifetimeArr: addArr(state.prestige.lifetimeArr, rewards.arrGained),
    },
    sprint: {
      ...state.sprint,
      ticketsCompleted: state.sprint.ticketsCompleted + 1,
      shippedTicketIds: [...state.sprint.shippedTicketIds, pr.ticketId],
    },
    story: nextStoryOnShip(state, inBlitz, isFiller),
    pipeline: {
      ...state.pipeline,
      pullRequests: state.pipeline.pullRequests.filter((item) => item.id !== pr.id),
    },
    reviewQueue: state.reviewQueue.filter((item) => item.prId !== pr.id),
    tutorial,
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

function runShipFollowups(
  state: GameState,
  events: readonly DomainEvent[],
  ticketTitle: string,
  escaped: EscapeProcessResult,
  rewards: EffectiveShipRewards,
  ticketId: TicketId,
): StepResult {
  const dop =
    escaped.escapedBugCount > 0
      ? breakShipCombo(state)
      : maybeRollCleanShipJackpot(state, ticketId, escaped.escapedBugCount);
  const m1 = mergeResult(events, dop);
  const m2 = mergeResult(m1.events, syncAvailableModels(m1.state));
  const m3 = mergeResult(
    m2.events,
    emitDeploySquawk(
      m2.state,
      ticketTitle,
      m2.state.stats.ticketsShipped,
      escaped.firstEscapedBugType,
      rewards.isFridayDeploy,
    ),
  );
  const m4 = mergeResult(m3.events, advanceChallengeOnPrShipped(m3.state, escaped.escapedBugCount));
  const m5 = mergeResult(m4.events, checkMilestones(m4.state));
  return mergeResult(m5.events, checkActProgression(m5.state));
}

/** Ships a deployed Pull Request: awards users/ARR/XP, jackpot/blitz bonuses, and handles escapes. */
export function shipPullRequest(state: GameState, pr: PullRequest): StepResult {
  const ticket = getTicketDef(pr.ticketId);
  const rewards = effectiveShipRewards(state, ticket);
  const escaped = applyBugEscapes(state, pr);
  const rewarded = applyShipRewards(
    escaped.state,
    pr,
    rewards,
    escaped.escapedBugCount,
    ticket.isFiller,
  );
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
  return runShipFollowups(rewarded, events, ticket.title, escaped, rewards, pr.ticketId);
}
