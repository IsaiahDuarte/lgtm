import { ACT23_TUNING } from "../content/act23/tuning-act23";
import { BUG_TYPES } from "../content/bugs";
import { EVENTS_TUNING } from "../content/events";
import type { GoldenPromptState } from "../domain-types";
import { checkMilestones } from "../economy/milestones";
import type { DomainEvent } from "../events";
import {
  effectiveFlowDurationSec,
  eligibleLatentBugs,
  goldenPromptBonusDollars,
  hasUpgradeEffect,
  incidentHazardPerMin,
} from "../formulas";
import { effectiveIncidentWarningSec } from "../formulas-v1";
import { isTutorialIntroCompleted } from "../progression/tutorial";
import { drawFrom } from "../rng";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { allocateEntityId, mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addDollars, addSeconds, ratio, seconds } from "../units";
import type { Seconds } from "../units";
import { incidentChooseResolution, spawnIncident } from "./incidents";

const SECONDS_PER_MINUTE = 60;

function scheduleNextGoldenPrompt(state: GameState): GameState {
  const minSec = EVENTS_TUNING.goldenPrompt.minIntervalSec;
  const maxSec = EVENTS_TUNING.goldenPrompt.maxIntervalSec;
  const draw = drawFrom(state.rng, "golden_prompt", (rng) => rng.nextInt(minSec, maxSec));
  return {
    ...state,
    rng: draw.rngState,
    events: {
      ...state.events,
      nextGoldenPromptAtSec: addSeconds(state.clock.elapsedSec, seconds(draw.value)),
    },
  };
}

function spawnGoldenPrompt(state: GameState): StepResult {
  const alloc = allocateEntityId(state, "gp");
  const gp: GoldenPromptState = {
    kind: "golden_prompt",
    id: alloc.id,
    phase: "drifting",
    remainingSec: EVENTS_TUNING.goldenPrompt.driftDurationSec,
    durationSec: EVENTS_TUNING.goldenPrompt.driftDurationSec,
    speedMultiplier: EVENTS_TUNING.goldenPrompt.speedMultiplier,
  };
  const next: GameState = {
    ...alloc.state,
    events: { ...alloc.state.events, activeEvent: gp, pendingWarning: null },
  };
  const events: DomainEvent[] = [{ type: "GoldenPromptSpawned", eventId: gp.id }];
  return mergeResult(events, triggerSquawk(next, { kind: "golden_prompt_dm" }));
}

function tickFlowState(state: GameState, dt: Seconds): StepResult {
  if (state.flow.activeRemainingSec <= 0) {
    if (state.flow.meter >= 1 && hasUpgradeEffect(state, "flow_auto_trigger")) {
      return triggerFlowState(state);
    }
    return { state, events: [] };
  }
  const remaining = seconds(Math.max(0, state.flow.activeRemainingSec - dt));
  const next: GameState = { ...state, flow: { ...state.flow, activeRemainingSec: remaining } };
  return remaining <= 0
    ? { state: next, events: [{ type: "FlowStateEnded" }] }
    : { state: next, events: [] };
}

function tickActiveIncident(
  state: GameState,
  active: Extract<NonNullable<GameState["events"]["activeEvent"]>, { readonly kind: "incident" }>,
  dt: Seconds,
): StepResult {
  const updated = { ...active, elapsedSec: addSeconds(active.elapsedSec, dt) };
  const nextState: GameState = { ...state, events: { ...state.events, activeEvent: updated } };
  if (
    updated.severity === "critical" &&
    hasUpgradeEffect(nextState, "auto_rollback") &&
    updated.elapsedSec >= ACT23_TUNING.skills.autoRollbackDelaySec
  ) {
    const ready: GameState = {
      ...nextState,
      events: { ...nextState.events, activeEvent: { ...updated, phase: "choose_resolution" } },
    };
    return incidentChooseResolution(ready, "rollback");
  }
  return { state: nextState, events: [] };
}

function tickActiveEvent(state: GameState, dt: Seconds): StepResult {
  const active = state.events.activeEvent;
  if (active === null) return { state, events: [] };
  if (active.kind === "incident") return tickActiveIncident(state, active, dt);

  const remaining = seconds(Math.max(0, active.remainingSec - dt));
  if (remaining > 0) {
    return {
      state: {
        ...state,
        events: { ...state.events, activeEvent: { ...active, remainingSec: remaining } },
      },
      events: [],
    };
  }

  const cleared: GameState = { ...state, events: { ...state.events, activeEvent: null } };
  const endEvents: DomainEvent[] =
    active.phase === "drifting"
      ? [
          { type: "GoldenPromptMissed", eventId: active.id },
          { type: "GoldenPromptEnded", eventId: active.id },
        ]
      : [{ type: "GoldenPromptEnded", eventId: active.id }];
  return { state: scheduleNextGoldenPrompt(cleared), events: endEvents };
}

function tickPendingWarning(state: GameState, dt: Seconds): StepResult {
  const warning = state.events.pendingWarning;
  if (warning === null) return { state, events: [] };

  const remaining = seconds(Math.max(0, warning.remainingSec - dt));
  if (remaining > 0) {
    return {
      state: {
        ...state,
        events: { ...state.events, pendingWarning: { ...warning, remainingSec: remaining } },
      },
      events: [],
    };
  }

  if (warning.kind === "incident") {
    return spawnIncident(state, warning.incidentBugId, warning.incidentScripted === true);
  }
  return spawnGoldenPrompt(state);
}

function maybeIssueScriptedIncident(state: GameState): StepResult | null {
  const scripted = EVENTS_TUNING.scriptedFirstIncident;
  if (
    state.tutorial.firstIncidentScripted ||
    state.clock.elapsedSec < scripted.triggerAtSec ||
    state.stats.ticketsShipped < scripted.minTicketsShipped
  ) {
    return null;
  }
  const message = BUG_TYPES[scripted.bugType].incidentSummary;
  const next: GameState = {
    ...state,
    tutorial: { ...state.tutorial, firstIncidentScripted: true },
    events: {
      ...state.events,
      pendingWarning: {
        kind: "incident",
        message,
        remainingSec: EVENTS_TUNING.warningDurationSec,
        incidentScripted: true,
      },
    },
  };
  return { state: next, events: [{ type: "EventWarningIssued", kind: "incident", message }] };
}

function maybeIssueGoldenPrompt(state: GameState): StepResult | null {
  if (state.clock.elapsedSec < state.events.nextGoldenPromptAtSec) {
    return null;
  }
  const message = EVENTS_TUNING.goldenPrompt.warningMessage;
  const next: GameState = {
    ...state,
    events: {
      ...state.events,
      pendingWarning: {
        kind: "golden_prompt",
        message,
        remainingSec: EVENTS_TUNING.warningDurationSec,
      },
    },
  };
  return { state: next, events: [{ type: "EventWarningIssued", kind: "golden_prompt", message }] };
}

function maybeIssueHazardIncident(state: GameState, dt: Seconds): StepResult {
  const lastAt = state.events.lastIncidentAtSec;
  const blocked = state.clock.act === 1 && !state.tutorial.firstIncidentScripted;
  const cooldownSec = state.upgrades.toggles.yoloMode
    ? EVENTS_TUNING.incident.minCooldownSec / ACT23_TUNING.yolo.incidentCooldownDivisor
    : EVENTS_TUNING.incident.minCooldownSec;
  const onCooldown = lastAt !== null && state.clock.elapsedSec - lastAt < cooldownSec;
  if (blocked || onCooldown) return { state, events: [] };
  const hazardPerMin = incidentHazardPerMin(state);
  if (hazardPerMin <= 0) return { state, events: [] };

  const fireProb = ratio(1 - Math.exp(-(hazardPerMin / SECONDS_PER_MINUTE) * dt));
  const roll = drawFrom(state.rng, "incidents", (rng) => rng.nextChance(fireProb));
  let next: GameState = { ...state, rng: roll.rngState };
  if (!roll.value) return { state: next, events: [] };

  const eligible = eligibleLatentBugs(next);
  const pick = drawFrom(next.rng, "incidents", (rng) => rng.nextInt(0, eligible.length - 1));
  next = { ...next, rng: pick.rngState };
  const chosenBug = eligible[pick.value];
  if (chosenBug === undefined) return { state: next, events: [] };

  const message = BUG_TYPES[chosenBug.bugType].incidentSummary;
  return {
    state: {
      ...next,
      events: {
        ...next.events,
        pendingWarning: {
          kind: "incident",
          message,
          remainingSec: effectiveIncidentWarningSec(next),
          incidentBugId: chosenBug.id,
          incidentScripted: false,
        },
      },
    },
    events: [{ type: "EventWarningIssued", kind: "incident", message }],
  };
}

function maybeIssueWarning(state: GameState, dt: Seconds): StepResult {
  const blocked = state.events.activeEvent !== null || state.events.pendingWarning !== null;
  if (blocked || !isTutorialIntroCompleted(state)) return { state, events: [] };
  return (
    maybeIssueScriptedIncident(state) ??
    maybeIssueGoldenPrompt(state) ??
    maybeIssueHazardIncident(state, dt)
  );
}

function tickLayoffBlitz(state: GameState, dt: Seconds): GameState {
  if (state.events.layoffBlitzRemainingSec <= 0) return state;
  const remaining = seconds(Math.max(0, state.events.layoffBlitzRemainingSec - dt));
  return { ...state, events: { ...state.events, layoffBlitzRemainingSec: remaining } };
}

/** Advances Flow State, Layoff Blitz, active events, 3 s warnings, and non-overlapping scheduling on Tick. */
export function tickEvents(state: GameState, dt: Seconds): StepResult {
  const blitzed = tickLayoffBlitz(state, dt);
  const flowRes = tickFlowState(blitzed, dt);
  if (flowRes.state.boss !== null || flowRes.state.mergeConflict !== null) return flowRes;
  if (flowRes.state.events.activeEvent !== null) {
    return mergeResult(flowRes.events, tickActiveEvent(flowRes.state, dt));
  }
  if (flowRes.state.events.pendingWarning !== null) {
    return mergeResult(flowRes.events, tickPendingWarning(flowRes.state, dt));
  }
  return mergeResult(flowRes.events, maybeIssueWarning(flowRes.state, dt));
}

/** Activates Flow State when the coffee-mug meter is full (spec-v1.md §5). */
export function triggerFlowState(state: GameState): StepResult {
  if (state.flow.activeRemainingSec > 0) return reject(state, "TriggerFlowState", "already_active");
  if (state.flow.meter < 1) return reject(state, "TriggerFlowState", "invalid_state");
  const durationSec = effectiveFlowDurationSec(state);
  const next: GameState = {
    ...state,
    flow: { meter: ratio(0), activeRemainingSec: durationSec, durationSec },
    stats: { ...state.stats, flowStatesTriggered: state.stats.flowStatesTriggered + 1 },
  };
  const afterSq = mergeResult(
    [{ type: "FlowStateActivated", durationSec }],
    triggerSquawk(next, { kind: "flow_activated" }),
  );
  return mergeResult(afterSq.events, checkMilestones(afterSq.state));
}

/** Activates a drifting Golden Prompt for 10 s of perfect vibes (0% bugs, x5 speed, cash burst). */
export function tapGoldenPrompt(state: GameState): StepResult {
  const active = state.events.activeEvent;
  if (active?.kind !== "golden_prompt") return reject(state, "TapGoldenPrompt", "not_found");
  if (active.phase !== "drifting") return reject(state, "TapGoldenPrompt", "already_active");

  const durationSec = EVENTS_TUNING.goldenPrompt.activeDurationSec;
  const bonus = goldenPromptBonusDollars(state);
  const activated: GoldenPromptState = {
    ...active,
    phase: "active",
    remainingSec: durationSec,
    durationSec,
  };
  const next: GameState = {
    ...state,
    currencies: { ...state.currencies, dollars: addDollars(state.currencies.dollars, bonus) },
    events: { ...state.events, activeEvent: activated },
    stats: { ...state.stats, goldenPromptsTapped: state.stats.goldenPromptsTapped + 1 },
  };
  return mergeResult(
    [{ type: "GoldenPromptActivated", eventId: active.id, durationSec }],
    checkMilestones(next),
  );
}
