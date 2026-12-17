import { CORE_TUNING } from "../content/events";
import { drawFrom } from "../rng";
import type { GameState } from "../state";
import type { StepResult } from "../step-result";
import { triggerSquawk } from "./squawk";

const CALM_DM_KINDS = ["review_request", "eod_demo", "skip_tests"] as const;

function isCalmWindow(state: GameState): boolean {
  return (
    state.events.activeEvent === null &&
    state.events.pendingWarning === null &&
    state.boss === null &&
    state.mergeConflict === null &&
    state.flow.activeRemainingSec <= 0
  );
}

function maybeTriggerCalmDmDecision(state: GameState): StepResult | null {
  if (
    state.squawk.pendingDmDecision !== null ||
    state.events.activeChallenge !== null ||
    state.stats.careerTicketsShipped < 1
  ) {
    return null;
  }
  const cooldown = CORE_TUNING.squawk.dmDecisionCooldownSec;
  const now = state.clock.elapsedSec;
  const lastAt = state.squawk.lastDmDecisionAtSec;
  if (now < cooldown || (lastAt !== null && now - lastAt < cooldown)) {
    return null;
  }
  const draw = drawFrom(state.rng, "squawk", (rng) => rng.nextInt(0, CALM_DM_KINDS.length - 1));
  const decisionKind = CALM_DM_KINDS[draw.value] ?? "review_request";
  const stamped: GameState = {
    ...state,
    rng: draw.rngState,
    squawk: { ...state.squawk, lastDmDecisionAtSec: now },
  };
  return triggerSquawk(stamped, { kind: "dm_decision", decisionKind });
}

function maybeTriggerAmbientBanter(state: GameState): StepResult | null {
  if (state.stats.hunksAccepted === 0 && state.stats.careerTicketsShipped === 0) {
    return null;
  }
  const cooldown = CORE_TUNING.squawk.ambientBanterCooldownSec;
  const now = state.clock.elapsedSec;
  const lastAt = state.squawk.lastAmbientBanterAtSec;
  if (now < cooldown || (lastAt !== null && now - lastAt < cooldown)) {
    return null;
  }
  const stamped: GameState = {
    ...state,
    squawk: { ...state.squawk, lastAmbientBanterAtSec: now },
  };
  return triggerSquawk(
    stamped,
    { kind: "ambient_banter" },
    {
      ticketsShipped: state.stats.ticketsShipped,
      incidents: state.stats.incidentsSurvived,
    },
  );
}

/** Emits calm ambient Squawk banter (~55s) and coworker DM decisions (~105s) during quiet ticks. */
export function tickSquawkAmbient(state: GameState): StepResult {
  if (!isCalmWindow(state)) return { state, events: [] };
  return (
    maybeTriggerCalmDmDecision(state) ?? maybeTriggerAmbientBanter(state) ?? { state, events: [] }
  );
}
