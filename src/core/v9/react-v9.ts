import type { DomainEvent } from "../events";
import type { GameState } from "../state";
import type { StepResult } from "../step-result";
import { syncOrgSeatsForAct } from "./agent-org";
import {
  offerPostmortemDraft,
  recordEndlessOkrIncident,
  recordEndlessOkrShip,
  syncSquadSlots,
} from "./endless-org";
import {
  recordBugCatchForTeach,
  recordCleanShipForPriya,
  recordPriyaCaughtBug,
} from "./teach-the-bot";

function reactToV9Event(state: GameState, ev: DomainEvent): StepResult {
  if (ev.type === "BugCaught") {
    return recordBugCatchForTeach(state, ev.bugType);
  }
  if (ev.type === "PrBounced" && ev.caughtBy === "priya") {
    return recordPriyaCaughtBug(state);
  }
  if (ev.type === "TicketShipped") {
    const events: DomainEvent[] = [];
    let current = state;
    if (ev.escapedBugCount === 0) {
      const priyaRes = recordCleanShipForPriya(current);
      current = priyaRes.state;
      events.push(...priyaRes.events);
    }
    const okrRes = recordEndlessOkrShip(current, ev.escapedBugCount);
    current = okrRes.state;
    events.push(...okrRes.events);
    return { state: current, events };
  }
  if (ev.type === "IncidentTriggered") {
    return { state: recordEndlessOkrIncident(state), events: [] };
  }
  if (ev.type === "IncidentResolved") {
    return offerPostmortemDraft(state, ev.incidentId);
  }
  if (ev.type === "ActAdvanced" || ev.type === "ModelUnlocked" || ev.type === "UpgradePurchased") {
    return { state: syncSquadSlots(syncOrgSeatsForAct(state)), events: [] };
  }
  return { state, events: [] };
}

/**
 * Post-step V9 reaction layer: observes domain events emitted by core systems and updates
 * Teach-the-Bot catches/offers, Priya trust, Org seats/squads, Endless OKRs, and Postmortem drafts.
 */
export function reactV9(result: StepResult): StepResult {
  let current = result.state;
  const appended: DomainEvent[] = [...result.events];

  for (const ev of result.events) {
    const res = reactToV9Event(current, ev);
    current = res.state;
    appended.push(...res.events);
  }
  return { state: current, events: appended };
}
