import { assertNever } from "../assert";
import { BUG_TYPES } from "../content/bugs";
import { CORE_TUNING } from "../content/events";
import type { BugType, LatentBug, PullRequest, TicketId } from "../domain-types";
import { syncAvailableModels, syncDerivedEconomy } from "../economy/income";
import { checkMilestones } from "../economy/milestones";
import type { DomainEvent } from "../events";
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
    nextTicketId = makeFillerTicketId(fillerNum);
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
      acc.insertedTickets.push(makeBugTicketId(acc.state.nextEntitySeq - 1));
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
): StepResult {
  let current = state;
  const events: DomainEvent[] = [];
  if (ticketsShipped === 1) {
    const firstSq = triggerSquawk(current, { kind: "first_ship" });
    current = firstSq.state;
    events.push(...firstSq.events);
  }
  const deployVars = {
    ticketTitle,
    version: `v1.${String(ticketsShipped)}.0`,
    users: current.product.users,
  };
  const deployTrigger =
    firstEscapedBugType !== null
      ? ({ kind: "deploy_buggy", bugType: firstEscapedBugType } as const)
      : ({ kind: "deploy_clean" } as const);
  const deploySq = triggerSquawk(current, deployTrigger, deployVars);
  return { state: deploySq.state, events: [...events, ...deploySq.events] };
}

function applyShipRewards(state: GameState, pr: PullRequest, escapedBugCount: number): GameState {
  const ticket = getTicketDef(pr.ticketId);
  const baseState: GameState = {
    ...state,
    currencies: {
      ...state.currencies,
      xp: addXp(state.currencies.xp, CORE_TUNING.review.ticketShipBaseXp),
    },
    product: {
      ...state.product,
      users: addUsers(state.product.users, ticket.baseUsersReward),
      arr: addArr(state.product.arr, ticket.baseArrReward),
    },
    prestige: {
      ...state.prestige,
      lifetimeArr: addArr(state.prestige.lifetimeArr, ticket.baseArrReward),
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
    stats: {
      ...state.stats,
      ticketsShipped: state.stats.ticketsShipped + 1,
      bugsShipped: state.stats.bugsShipped + escapedBugCount,
    },
  };
  return syncDerivedEconomy(baseState);
}

/** Ships a deployed Pull Request: awards users/ARR/XP, handles escaped bugs, and records shipment. */
export function shipPullRequest(state: GameState, pr: PullRequest): StepResult {
  const ticket = getTicketDef(pr.ticketId);
  const escaped = applyBugEscapes(state, pr);
  const rewarded = applyShipRewards(escaped.state, pr, escaped.escapedBugCount);
  const shipEvent: DomainEvent = {
    type: "TicketShipped",
    ticketId: pr.ticketId,
    prId: pr.id,
    usersGained: ticket.baseUsersReward,
    arrGained: ticket.baseArrReward,
    escapedBugCount: escaped.escapedBugCount,
  };
  const modelsRes = mergeResult([shipEvent], syncAvailableModels(rewarded));
  const squawkRes = mergeResult(
    modelsRes.events,
    emitDeploySquawk(
      modelsRes.state,
      ticket.title,
      modelsRes.state.stats.ticketsShipped,
      escaped.firstEscapedBugType,
    ),
  );
  return mergeResult(squawkRes.events, checkMilestones(squawkRes.state));
}
