import { ACT23_TUNING } from "../content/act23/tuning-act23";
import { getModelCapabilities } from "../content/catalog";
import type { DomainEvent } from "../events";
import { effectiveAgentQueueCap } from "../formulas";
import { effectiveAutoPromptIntervalSec, effectiveSwarmLaneCount } from "../formulas-v1";
import { drawFrom } from "../rng";
import { canPrompt } from "../selectors/selectors";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { mergeResult } from "../step-result";
import type { StepResult } from "../step-result";
import { addXp, ratio, seconds } from "../units";
import type { Seconds } from "../units";
import {
  hasBlockingMinigame,
  maybeTriggerSwarmConflict,
  tickMergeConflict,
} from "./merge-conflict";
import { acceptHunk, promptCode } from "./prompt";
import { tickRiskPolicySwarm } from "../v6/risk-policy";

const SECONDS_PER_MINUTE = 60;

function laneActiveHunkCount(state: GameState, laneIndex: number): number {
  let count = 0;
  for (const hunk of state.editor.hunks) {
    if (
      hunk.laneIndex === laneIndex &&
      (hunk.status === "streaming" || hunk.status === "pending" || hunk.status === "reviewing")
    ) {
      count += 1;
    }
  }
  return count;
}

function tickAgentAutoPrompt(state: GameState, dt: Seconds): StepResult {
  const caps = getModelCapabilities(state.model.activeModelId);
  if (!caps.autoPrompts || state.mergeConflict !== null) return { state, events: [] };

  const remaining = seconds(Math.max(0, state.agentAutoPromptCooldownSec - dt));
  if (remaining > 0) {
    return { state: { ...state, agentAutoPromptCooldownSec: remaining }, events: [] };
  }

  let current: GameState = {
    ...state,
    agentAutoPromptCooldownSec: effectiveAutoPromptIntervalSec(state),
  };
  const queueCap = effectiveAgentQueueCap(current);
  const events: DomainEvent[] = [];
  const spawnedLanes: number[] = [];

  for (let laneIndex = 0; laneIndex < current.swarmLaneCount; laneIndex += 1) {
    if (laneActiveHunkCount(current, laneIndex) >= queueCap || !canPrompt(current)) continue;
    const prompted = promptCode(current, laneIndex);
    current = prompted.state;
    events.push(...prompted.events);
    if (prompted.events.some((ev) => ev.type === "HunkStreamed")) {
      spawnedLanes.push(laneIndex);
    }
  }

  return mergeResult(events, maybeTriggerSwarmConflict(current, spawnedLanes));
}

function maybeTriggerYoloRmRf(state: GameState, acceptedCount: number): StepResult {
  if (acceptedCount <= 0) return { state, events: [] };
  let current = state;
  let triggered = false;
  for (let i = 0; i < acceptedCount; i += 1) {
    const roll = drawFrom(current.rng, "events", (rng) =>
      rng.nextChance(ACT23_TUNING.yolo.rmRfChancePerHunk),
    );
    current = { ...current, rng: roll.rngState };
    if (roll.value) {
      triggered = true;
      break;
    }
  }
  if (!triggered) return { state: current, events: [] };

  const recovered: GameState = {
    ...current,
    editor: {
      ...current.editor,
      hunks: current.editor.hunks.filter((hunk) => hunk.status !== "pending"),
    },
    currencies: {
      ...current.currencies,
      xp: addXp(current.currencies.xp, ACT23_TUNING.yolo.rmRfRecoveryXp),
    },
    stats: {
      ...current.stats,
      rmRfSurvived: current.stats.rmRfSurvived + 1,
      lifetimeXp: addXp(current.stats.lifetimeXp, ACT23_TUNING.yolo.rmRfRecoveryXp),
    },
  };
  return triggerSquawk(recovered, { kind: "rm_rf_event" });
}

function tickYoloAutoAccept(state: GameState): StepResult {
  if (!state.upgrades.toggles.yoloMode || state.mergeConflict !== null) {
    return { state, events: [] };
  }
  const pendingIds = state.editor.hunks
    .filter((hunk) => hunk.status === "pending")
    .map((hunk) => hunk.id);
  if (pendingIds.length === 0) return { state, events: [] };

  let current = state;
  const events: DomainEvent[] = [];
  let acceptedCount = 0;

  for (const hunkId of pendingIds) {
    if (!current.editor.hunks.some((h) => h.id === hunkId && h.status === "pending")) continue;
    const accepted = acceptHunk(current, hunkId);
    current = accepted.state;
    events.push(...accepted.events);
    if (accepted.events.some((ev) => ev.type === "HunkAccepted")) {
      acceptedCount += 1;
      current = {
        ...current,
        stats: { ...current.stats, yoloHunksAccepted: current.stats.yoloHunksAccepted + 1 },
      };
    }
  }

  return mergeResult(events, maybeTriggerYoloRmRf(current, acceptedCount));
}

function tickAmbientKeyboardCat(state: GameState, dt: Seconds): GameState {
  if (hasBlockingMinigame(state)) return state;
  const hasActiveHunk = state.editor.hunks.some(
    (hunk) => hunk.status === "streaming" || hunk.status === "pending",
  );
  if (!hasActiveHunk) return state;

  const chance = ratio(
    1 - Math.exp(-(ACT23_TUNING.ambient.keyboardCatRatePerMin / SECONDS_PER_MINUTE) * dt),
  );
  const roll = drawFrom(state.rng, "events", (rng) => rng.nextChance(chance));
  const withRng: GameState = { ...state, rng: roll.rngState };
  if (!roll.value) return withRng;
  return {
    ...withRng,
    stats: { ...withRng.stats, catWalkedKeyboard: withRng.stats.catWalkedKeyboard + 1 },
  };
}

function tickGoldenPromptAutoAccept(state: GameState): StepResult {
  const active = state.events.activeEvent;
  if (active?.kind !== "golden_prompt" || active.phase !== "active") {
    return { state, events: [] };
  }
  if (state.mergeConflict !== null) return { state, events: [] };
  const pendingIds = state.editor.hunks
    .filter((hunk) => hunk.status === "pending" && hunk.bug === null)
    .map((hunk) => hunk.id);
  if (pendingIds.length === 0) return { state, events: [] };

  let current = state;
  const events: DomainEvent[] = [];
  for (const hunkId of pendingIds) {
    const stillCleanPending = current.editor.hunks.some(
      (h) => h.id === hunkId && h.status === "pending" && h.bug === null,
    );
    if (!stillCleanPending) continue;
    const accepted = acceptHunk(current, hunkId);
    current = accepted.state;
    events.push(...accepted.events);
  }
  return { state: current, events };
}

/** Runs Swarm lane syncing, merge-conflict countdown, Agent auto-prompt, YOLO/Golden auto-accept, and desk cat. */
export function tickAgentAndYolo(state: GameState, dt: Seconds): StepResult {
  const afterConflict = tickMergeConflict(state, dt);
  const targetLanes = effectiveSwarmLaneCount(afterConflict);
  const synced =
    afterConflict.swarmLaneCount === targetLanes
      ? afterConflict
      : { ...afterConflict, swarmLaneCount: targetLanes };
  const yoloRes = tickYoloAutoAccept(synced);
  const policyRes = mergeResult(yoloRes.events, tickRiskPolicySwarm(yoloRes.state));
  const goldenRes = mergeResult(policyRes.events, tickGoldenPromptAutoAccept(policyRes.state));
  const agentRes = mergeResult(goldenRes.events, tickAgentAutoPrompt(goldenRes.state, dt));
  return { state: tickAmbientKeyboardCat(agentRes.state, dt), events: agentRes.events };
}
