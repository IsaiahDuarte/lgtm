import { ACT23_TUNING } from "./content/act23/tuning-act23";
import { ALL_UPGRADES, getModelCapabilities, getModelDef } from "./content/catalog";
import type { V1UpgradeEffectKind } from "./content/catalog";
import { DOPAMINE_TUNING } from "./content/dopamine-tuning";
import { CORE_TUNING, EVENTS_TUNING } from "./content/events";
import { BEAT_MAX, BEAT_MIN, TOKENS_PER_LINE } from "./content/model-tiers";
import { ACT1_MODELS } from "./content/models";
import {
  effectiveStanceHunkCreditBonus,
  effectiveStanceTokenMult,
  effectiveV6SpeedMultiplier,
} from "./formulas-v6";
import type { GameState } from "./state";
import { seconds, tokens } from "./units";
import type { Seconds, Tokens } from "./units";

function sumTierUpgradeEffect(state: GameState, effectKind: V1UpgradeEffectKind): number {
  let total = 0;
  for (const def of ALL_UPGRADES) {
    if (def.effectKind !== effectKind) continue;
    const level = state.upgrades[def.category][def.id] ?? 0;
    if (level > 0) total += level * def.effectPerLevel;
  }
  return total;
}

/** Combined uncapped speed multiplier from Fast Stream, Flow, Golden, YOLO, and V6 modifiers. */
export function rawPromptSpeedMultiplier(state: GameState): number {
  const speedMult = 1 + sumTierUpgradeEffect(state, "stream_speed_pct");
  const flowMult = state.flow.activeRemainingSec > 0 ? EVENTS_TUNING.flow.speedMultiplier : 1;
  const yoloMult = state.upgrades.toggles.yoloMode ? ACT23_TUNING.yolo.speedMultiplier : 1;
  const active = state.events.activeEvent;
  const goldenMult =
    active?.kind === "golden_prompt" && active.phase === "active" ? active.speedMultiplier : 1;
  return speedMult * flowMult * goldenMult * yoloMult * effectiveV6SpeedMultiplier(state);
}

/** Active parallel editor lanes for a given model ID (1 normally; 2..8 for Flagship Megacluster). */
export function effectiveLanesForModel(
  state: GameState,
  modelId: string = state.model.activeModelId,
): number {
  const caps = getModelCapabilities(modelId);
  if (caps.maxSwarmLanes <= 1) return 1;
  const bonusLanes = Math.trunc(sumTierUpgradeEffect(state, "swarm_lanes"));
  return Math.min(
    ACT23_TUNING.skills.maxSwarmLanesCap,
    Math.min(caps.maxSwarmLanes, caps.baseSwarmLanes + bonusLanes),
  );
}

/** Unclamped prompt beat duration in seconds before applying [BEAT_MIN, BEAT_MAX] (V7 §2.3). */
export function rawBeatSec(state: GameState, modelId: string = state.model.activeModelId): number {
  const model = getModelDef(modelId) ?? ACT1_MODELS[0];
  return model.beatSec / rawPromptSpeedMultiplier(state);
}

/**
 * Clamped readable prompt beat in [BEAT_MIN 1.1s, BEAT_MAX 2.4s] (V7 §2.3).
 * Never strobes below 1.1s for any tier, stance, upgrade, Flow, or Golden combination.
 */
export function effectiveBeat(
  state: GameState,
  modelId: string = state.model.activeModelId,
): Seconds {
  const raw = rawBeatSec(state, modelId);
  return seconds(Math.min(BEAT_MAX, Math.max(BEAT_MIN, raw)));
}

/**
 * Overflow speed ratio converted into Weight whenever rawBeat drops below BEAT_MIN (V7 §2.3).
 * Returns `1` when rawBeat >= BEAT_MIN, otherwise `BEAT_MIN / rawBeat > 1`.
 */
export function beatOverflow(
  state: GameState,
  modelId: string = state.model.activeModelId,
): number {
  const raw = rawBeatSec(state, modelId);
  return raw < BEAT_MIN ? BEAT_MIN / raw : 1;
}

/**
 * Exact per-hunk ticket weight delivered by a single lane's beat (equals `tierWeight` on 1-lane
 * tiers; per-lane share on Flagship so N parallel lanes deliver `tierWeight` total per beat).
 */
export function tierPerHunkWeight(
  state: GameState,
  modelId: string = state.model.activeModelId,
): number {
  const model = getModelDef(modelId) ?? ACT1_MODELS[0];
  const stanceCredit = 1 + effectiveStanceHunkCreditBonus(state);
  const extraLines = sumTierUpgradeEffect(state, "lines_per_hunk");
  const linesBonus = Math.floor(extraLines / DOPAMINE_TUNING.hunkCredit.linesPerExtraCredit);
  return model.weight * stanceCredit * beatOverflow(state, modelId) + linesBonus;
}

/**
 * Total Weight delivered per beat across all active lanes (V7 §2.1, §5.3):
 * always equals `tierPerHunkWeight(state, modelId) * effectiveLanesForModel(state, modelId)`.
 */
export function tierWeight(state: GameState, modelId: string = state.model.activeModelId): number {
  const model = getModelDef(modelId) ?? ACT1_MODELS[0];
  return tierPerHunkWeight(state, model.id) * effectiveLanesForModel(state, model.id);
}

/**
 * Display Speed in tokens/sec (V7 §2.1):
 * `Math.round(effectiveLines * tierWeight * TOKENS_PER_LINE / effectiveBeat)`.
 */
export function tierSpeedTokPerSec(
  state: GameState,
  modelId: string = state.model.activeModelId,
): number {
  const model = getModelDef(modelId) ?? ACT1_MODELS[0];
  const effectiveLines = Math.max(
    1,
    Math.round(model.linesPerHunk + sumTierUpgradeEffect(state, "lines_per_hunk")),
  );
  return Math.round(
    (effectiveLines * tierWeight(state, modelId) * TOKENS_PER_LINE) / effectiveBeat(state, modelId),
  );
}

/** Effective token cost per prompt for a specific model tier (V7 §2.4, §2.5.1). */
export function effectivePromptTokenCostForModel(state: GameState, modelId: string): Tokens {
  const model = getModelDef(modelId) ?? ACT1_MODELS[0];
  const reduction = Math.min(1, sumTierUpgradeEffect(state, "token_cost_reduction"));
  const flowMult = state.flow.activeRemainingSec > 0 ? EVENTS_TUNING.flow.tokenCostMultiplier : 1;
  const raw = model.tokenCost * (1 - reduction) * flowMult * effectiveStanceTokenMult(state);
  return tokens(Math.max(CORE_TUNING.tokens.minPromptCost, Math.floor(raw)));
}
