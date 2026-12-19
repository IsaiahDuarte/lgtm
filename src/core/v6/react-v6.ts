import { V6_TUNING } from "../content/v6/tuning-v6";
import type { DomainEvent } from "../events";
import { effectiveStanceDebtPerAccept } from "../formulas-v6";
import type { GameState } from "../state";
import type { StepResult } from "../step-result";
import { maybeOfferAutopilot, recordAutopilotEvents } from "./autopilot";
import {
  maybePayTestNecromancer,
  maybeTriggerAgentWander,
  recordMergeConflictOutcome,
} from "./quirks";
import { evaluateStickerDrops } from "./stickers";
import { maybeTriggerSurgeOnShip, recordFrontPageUsers } from "./surges";
import { applyTechDebtDelta } from "./tech-debt";

function syncV6StatsFromEvents(state: GameState, events: readonly DomainEvent[]): GameState {
  let { crits, oneShots, jackpots, bestJackpot, goldenMissed } = state.v6.stats;
  let changed = false;
  for (const ev of events) {
    if (ev.type === "HunkCritted") {
      crits += 1;
      changed = true;
    } else if (ev.type === "OneShotLanded") {
      oneShots += 1;
      changed = true;
    } else if (ev.type === "ShipJackpot") {
      jackpots += 1;
      bestJackpot = Math.max(bestJackpot, ev.multiplier);
      changed = true;
    } else if (ev.type === "GoldenPromptMissed") {
      goldenMissed += 1;
      changed = true;
    }
  }
  if (!changed) return state;
  return {
    ...state,
    v6: {
      ...state.v6,
      stats: { ...state.v6.stats, crits, oneShots, jackpots, bestJackpot, goldenMissed },
    },
  };
}

function reactToSingleEvent(state: GameState, ev: DomainEvent): StepResult {
  if (ev.type === "PrBounced") {
    return maybePayTestNecromancer(state, ev.prId, ev.bugType);
  }
  if (ev.type === "BugCaught") {
    return maybePayTestNecromancer(state, ev.hunkId, ev.bugType);
  }
  if (ev.type === "HunkStreamed") {
    return maybeTriggerAgentWander(state);
  }
  if (ev.type === "HunkAccepted") {
    const debt = effectiveStanceDebtPerAccept(state);
    return debt > 0 ? applyTechDebtDelta(state, debt) : { state, events: [] };
  }
  if (ev.type === "ReviewCompletedClean") {
    return applyTechDebtDelta(state, 0 - V6_TUNING.techDebt.cleanReviewRelief);
  }
  if (ev.type === "IncidentResolved" && ev.resolution === "hotfix") {
    return applyTechDebtDelta(state, V6_TUNING.techDebt.hotfixDelta);
  }
  if (ev.type === "MergeConflictTriggered" && ev.resolved) {
    return recordMergeConflictOutcome(state, true);
  }
  return { state, events: [] };
}

function reactToTicketShipped(
  state: GameState,
  ev: Extract<DomainEvent, { readonly type: "TicketShipped" }>,
): StepResult {
  const events: DomainEvent[] = [];
  let current = recordFrontPageUsers(state, ev.usersGained);
  if (ev.escapedBugCount > 0) {
    const debtRes = applyTechDebtDelta(
      current,
      ev.escapedBugCount * V6_TUNING.techDebt.escapedBugDelta,
    );
    current = debtRes.state;
    events.push(...debtRes.events);
  }
  const surgeRes = maybeTriggerSurgeOnShip(current, ev.escapedBugCount);
  current = surgeRes.state;
  events.push(...surgeRes.events);
  return { state: current, events };
}

/**
 * Post-step V6 reaction layer: observes domain events emitted by core systems and applies
 * Necromancer bounties, Agent Wander, Merge Lord progress, Tech Debt, Viral Surges,
 * Autopilot tracking/offers, V6 stats, and Laptop Sticker drops.
 */
export function reactV6(prev: GameState, result: StepResult): StepResult {
  let current = syncV6StatsFromEvents(result.state, result.events);
  const appended: DomainEvent[] = [...result.events];

  // Reset Merge Lord chain if an active merge conflict expired unresolved during Tick.
  if (
    prev.mergeConflict !== null &&
    current.mergeConflict === null &&
    !result.events.some((ev) => ev.type === "MergeConflictTriggered" && ev.resolved)
  ) {
    const resetRes = recordMergeConflictOutcome(current, false);
    current = resetRes.state;
    appended.push(...resetRes.events);
  }

  for (const ev of result.events) {
    const res =
      ev.type === "TicketShipped"
        ? reactToTicketShipped(current, ev)
        : reactToSingleEvent(current, ev);
    current = res.state;
    appended.push(...res.events);
  }

  const apTrack = recordAutopilotEvents(current, appended);
  current = apTrack.state;
  appended.push(...apTrack.events);

  const apOffer = maybeOfferAutopilot(current);
  current = apOffer.state;
  appended.push(...apOffer.events);

  const stickerRes = evaluateStickerDrops(prev, current, appended);
  current = stickerRes.state;
  appended.push(...stickerRes.events);

  return { state: current, events: appended };
}
