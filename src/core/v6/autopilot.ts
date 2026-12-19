import { V6_TUNING } from "../content/v6/tuning-v6";
import { acceptHunk, promptCode } from "../editor/prompt";
import type { DomainEvent } from "../events";
import { spawnIncident } from "../events/incidents";
import { countOwnedPractices } from "../formulas-v6";
import { manualAdvancePr } from "../pipeline/pipeline";
import { countStoryTicketsShippedInAct } from "../progression/acts";
import { drawFrom } from "../rng";
import { canPrompt } from "../selectors/selectors";
import type { GameState } from "../state";
import type { AutopilotOutcome } from "../state-v6";
import { mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addDollars, dollars, ratio, seconds } from "../units";
import type { Seconds } from "../units";

function isAutopilotBlocked(state: GameState): boolean {
  return (
    state.v6.rewrite !== null ||
    state.v6.vibe.pending !== null ||
    state.boss !== null ||
    state.mergeConflict !== null ||
    state.jobHopOffer !== null ||
    state.ending !== null ||
    state.events.activeEvent?.kind === "incident"
  );
}

/** Returns true when StartAutopilot will be accepted (single source of truth for command & selector). */
export function canStartAutopilot(state: GameState): boolean {
  return state.v6.autopilot.phase === "offered" && !isAutopilotBlocked(state);
}

/** Transitions Autopilot from `locked` -> `offered` in late Act 2 once Act 2 story ships & YOLO Mode are met. */
export function maybeOfferAutopilot(state: GameState): StepResult {
  const cfg = V6_TUNING.autopilot;
  if (state.v6.autopilot.phase !== "locked") return { state, events: [] };
  if (state.clock.act !== cfg.unlockAct) return { state, events: [] };
  if (countStoryTicketsShippedInAct(state, 2) < cfg.unlockMinAct2Ships)
    return { state, events: [] };
  if ((state.upgrades.tools["yolo_mode_unlock"] ?? 0) <= 0) return { state, events: [] };
  return {
    state: {
      ...state,
      v6: { ...state.v6, autopilot: { ...state.v6.autopilot, phase: "offered" } },
    },
    events: [{ type: "AutopilotOffered" }],
  };
}

/** Starts the late-Act-2 60s Autopilot beat (x1.5 stream speed, x2 cash, hands-off shipping). */
export function startAutopilot(state: GameState): StepResult {
  if (state.v6.autopilot.phase !== "offered") {
    return reject(state, "StartAutopilot", "v6_locked");
  }
  if (isAutopilotBlocked(state)) {
    return reject(state, "StartAutopilot", "v6_busy");
  }
  const durationSec = V6_TUNING.autopilot.durationSec;
  return {
    state: {
      ...state,
      v6: {
        ...state.v6,
        autopilot: {
          phase: "running",
          remainingSec: durationSec,
          durationSec,
          ticketsShipped: 0,
          dollarsEarned: dollars(0),
          bugsShipped: 0,
          lastOutcome: null,
        },
      },
    },
    events: [{ type: "AutopilotStarted", durationSec }],
  };
}

function finalizeAutopilot(state: GameState, outcome: AutopilotOutcome): StepResult {
  const ap = state.v6.autopilot;
  const doneState: GameState = {
    ...state,
    v6: {
      ...state.v6,
      autopilot: {
        ...ap,
        phase: "done",
        remainingSec: seconds(0),
        lastOutcome: outcome,
      },
    },
  };
  const endedEvent: DomainEvent = {
    type: "AutopilotEnded",
    outcome,
    ticketsShipped: ap.ticketsShipped,
    dollarsEarned: ap.dollarsEarned,
    bugsShipped: ap.bugsShipped,
  };
  if (outcome === "cascade" && doneState.events.activeEvent?.kind !== "incident") {
    return mergeResult([endedEvent], spawnIncident(doneState, undefined, false));
  }
  return { state: doneState, events: [endedEvent] };
}

/** Cancels a running 60s Autopilot beat cleanly so the player retakes manual control. */
export function cancelAutopilot(state: GameState): StepResult {
  if (state.v6.autopilot.phase !== "running") {
    return reject(state, "CancelAutopilot", "v6_invalid_target");
  }
  return finalizeAutopilot(state, "cancelled");
}

function runAutopilotAutoActions(state: GameState): StepResult {
  let current = state;
  const events: DomainEvent[] = [];

  const pendingIds = current.editor.hunks.filter((h) => h.status === "pending").map((h) => h.id);
  for (const hunkId of pendingIds) {
    if (!current.editor.hunks.some((h) => h.id === hunkId && h.status === "pending")) continue;
    const accepted = acceptHunk(current, hunkId);
    current = accepted.state;
    events.push(...accepted.events);
  }
  const waitingPrIds = current.pipeline.pullRequests
    .filter(
      (pr) => pr.status === "waiting_manual" && (pr.stage === "merge" || pr.stage === "deploy"),
    )
    .map((pr) => pr.id);
  for (const prId of waitingPrIds) {
    const livePr = current.pipeline.pullRequests.find((p) => p.id === prId);
    if (
      livePr?.status !== "waiting_manual" ||
      (livePr.stage !== "merge" && livePr.stage !== "deploy")
    ) {
      continue;
    }
    const advanced = manualAdvancePr(current, prId);
    current = advanced.state;
    events.push(...advanced.events);
  }
  const hasOpenHunk = current.editor.hunks.some(
    (h) => h.status === "streaming" || h.status === "pending",
  );
  if (!hasOpenHunk && canPrompt(current)) {
    const prompted = promptCode(current, 0);
    current = prompted.state;
    events.push(...prompted.events);
  }
  return { state: current, events };
}

function rollAutopilotCascade(state: GameState, newShips: number): StepResult {
  if (newShips <= 0) return { state, events: [] };
  const cfg = V6_TUNING.autopilot;
  const chance = ratio(
    Math.max(
      cfg.minCascadeChance,
      cfg.baseCascadeChance - cfg.cascadeReductionPerPractice * countOwnedPractices(state),
    ),
  );
  let current = state;
  for (let i = 0; i < newShips; i += 1) {
    const roll = drawFrom(current.rng, "v6", (r) => r.nextChance(chance));
    current = { ...current, rng: roll.rngState };
    if (roll.value) return finalizeAutopilot(current, "cascade");
  }
  return { state: current, events: [] };
}

/** Accumulates tickets/dollars/bugs during a running Autopilot and rolls cascade risk on ships. */
export function recordAutopilotEvents(
  state: GameState,
  stepEvents: readonly DomainEvent[],
): StepResult {
  if (state.v6.autopilot.phase !== "running") return { state, events: [] };
  let tickets = state.v6.autopilot.ticketsShipped;
  let earned = state.v6.autopilot.dollarsEarned;
  let bugs = state.v6.autopilot.bugsShipped;
  let newShips = 0;

  for (const ev of stepEvents) {
    if (ev.type === "HunkAccepted") earned = addDollars(earned, ev.bountyDollars);
    if (ev.type === "TicketShipped") {
      tickets += 1;
      newShips += 1;
      bugs += ev.escapedBugCount;
    }
  }
  const updated: GameState = {
    ...state,
    v6: {
      ...state.v6,
      autopilot: {
        ...state.v6.autopilot,
        ticketsShipped: tickets,
        dollarsEarned: earned,
        bugsShipped: bugs,
      },
    },
  };
  return rollAutopilotCascade(updated, newShips);
}

/** Advances the 60s Autopilot timer and drives rapid hands-off prompting, accepting, and merging. */
export function tickAutopilot(state: GameState, dt: Seconds): StepResult {
  if (state.v6.autopilot.phase !== "running") return { state, events: [] };
  if (isAutopilotBlocked(state)) return { state, events: [] };

  const actions = runAutopilotAutoActions(state);
  const remainingSec = seconds(Math.max(0, actions.state.v6.autopilot.remainingSec - dt));
  const updated: GameState = {
    ...actions.state,
    v6: {
      ...actions.state.v6,
      autopilot: { ...actions.state.v6.autopilot, remainingSec },
    },
  };
  if (remainingSec <= 0) {
    return mergeResult(actions.events, finalizeAutopilot(updated, "brilliant"));
  }
  return { state: updated, events: actions.events };
}
