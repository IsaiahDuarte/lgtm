import { assertNever } from "../assert";
import { BUG_TYPES } from "../content/bugs";
import type { BugType, LatentBug, PullRequest, TicketId } from "../domain-types";
import { makeBugTicketId } from "../progression/tickets";
import type { GameState } from "../state";
import { allocateEntityId } from "../step-result";
import { ratio } from "../units";
import type { Ratio } from "../units";

/** Outcome of processing all escaped bugs carried by a shipped Pull Request. */
export interface EscapeProcessResult {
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

/** Applies coverage debt, bug tickets, and latent prod bugs for every escaped bug in a PR. */
export function applyBugEscapes(state: GameState, pr: PullRequest): EscapeProcessResult {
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
