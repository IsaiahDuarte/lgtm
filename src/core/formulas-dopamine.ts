import { ALL_UPGRADES } from "./content/catalog";
import type { V1UpgradeDef, V1UpgradeEffectKind } from "./content/catalog";
import { DOPAMINE_TUNING } from "./content/dopamine-tuning";
import { CORE_TUNING, EVENTS_TUNING } from "./content/events";
import type { PracticeCatcherId } from "./content/schemas";
import type { MttrTierDef } from "./content/tuning-schemas";
import {
  effectiveBeat,
  effectiveLanesForModel,
  tierPerHunkWeight,
  tierSpeedTokPerSec,
  tierWeight,
} from "./formulas-tiers";
import { isAutopilotActivelyRunning } from "./formulas-v6";
import type { GameState } from "./state";
import { lessons, ratio, seconds } from "./units";
import type { Lessons, Ratio, Seconds } from "./units";

export { rawPromptSpeedMultiplier } from "./formulas-tiers";

/** Returns the owned level (0 if unowned) of an upgrade in state. */
export function getUpgradeLevel(state: GameState, def: V1UpgradeDef): number {
  return state.upgrades[def.category][def.id] ?? 0;
}

/** Sums `ownedLevel * effectPerLevel` across all 54 V1 upgrades matching an effectKind. */
export function sumUpgradeEffect(state: GameState, effectKind: V1UpgradeEffectKind): number {
  let total = 0;
  for (const def of ALL_UPGRADES) {
    if (def.effectKind !== effectKind) continue;
    const level = getUpgradeLevel(state, def);
    if (level > 0) total += level * def.effectPerLevel;
  }
  return total;
}

/** Computes the Ship Streak combo multiplier (x1.0 -> x5.0) for a given combo count. */
export function comboMultiplierForCount(comboCount: number): number {
  const cfg = DOPAMINE_TUNING.combo;
  const tiers = Math.floor(Math.max(0, comboCount) / cfg.stepsPerTier);
  return Math.min(cfg.maxMultiplier, 1 + tiers * cfg.bonusPerTier);
}

/** Current Ship Streak combo multiplier (x1.0 -> x5.0, +0.5x per 5 consecutive accepted hunks). */
export function effectiveComboMultiplier(state: GameState): number {
  return comboMultiplierForCount(state.editor.comboCount);
}

/** Returns true when Flow State, Golden Prompt, or 60s Autopilot energizes cadence floors. */
export function isEnergizedCadenceBurst(state: GameState): boolean {
  const active = state.events.activeEvent;
  const goldenActive = active?.kind === "golden_prompt" && active.phase === "active";
  return state.flow.activeRemainingSec > 0 || goldenActive || isAutopilotActivelyRunning(state);
}

/** Returns active parallel editor lane count (1 normally, 2..8 for Flagship Megacluster). */
export function effectiveSwarmLaneCount(state: GameState): number {
  return effectiveLanesForModel(state, state.model.activeModelId);
}

/**
 * Effective seconds to stream one hunk under the V7 readable beat contract ([1.1s, 2.4s]).
 * Excess speed below 1.1s overflows cleanly into Weight instead of strobing prompts.
 */
export function effectiveStreamDurationSec(state: GameState): Seconds {
  return effectiveBeat(state);
}

/**
 * Effective cooldown between Agent/Swarm auto-prompts per lane, obeying the V7 readable beat
 * contract ([1.1s, 2.4s]). Flagship lanes are phase-staggered across the beat.
 */
export function effectiveAutoPromptIntervalSec(state: GameState): Seconds {
  return effectiveBeat(state);
}

/** Total per-beat prompt Weight across active lanes (V7 §2.1). */
export function effectivePromptPower(state: GameState): number {
  return tierWeight(state);
}

/** Display tokens/sec readout delegating directly to V7 `tierSpeedTokPerSec(state)`. */
export function effectiveTokensPerSec(state: GameState): number {
  return tierSpeedTokPerSec(state);
}

/**
 * Exact (possibly fractional) ticket hunk-credit per accepted hunk delegating to V7
 * `tierPerHunkWeight(state)` for deterministic fractional carry via `hunkCreditForAccept()`.
 */
export function effectiveHunkCreditExact(state: GameState): number {
  return Math.max(1, tierPerHunkWeight(state));
}

/**
 * Pure deterministic carry helper turning a fractional exact credit rate into an integer credit
 * for zero-based `acceptIndex`, preserving exact cumulative credit over N accepts (e.g. `1.45`
 * over 20 accepts sums to `29`) without mutable accumulator state.
 */
export function hunkCreditForAccept(exactCredit: number, acceptIndex: number): number {
  if (!Number.isFinite(exactCredit) || !Number.isFinite(acceptIndex)) return 1;
  return Math.max(
    1,
    Math.floor((acceptIndex + 1) * exactCredit) - Math.floor(acceptIndex * exactCredit),
  );
}

/**
 * Ticket hunk-credit granted per accepted hunk: integer floor of `effectiveHunkCreditExact(state)`
 * (always >= 1).
 */
export function effectiveHunkCredit(state: GameState): number {
  return Math.max(1, Math.floor(effectiveHunkCreditExact(state)));
}

/** Estimated big-hunk accepts remaining on the active ticket given effectiveHunkCredit(). */
export function estimatedHunksRemaining(state: GameState): number {
  const rawRemaining = Math.max(
    0,
    state.sprint.hunksRequiredForTicket -
      state.sprint.hunksCommittedInTicket -
      state.editor.hunksAcceptedSinceLastCommit,
  );
  return Math.ceil(rawRemaining / effectiveHunkCredit(state));
}

/** Total big-hunk accepts required for the active ticket (e.g. "196 -> 49 big hunks"). */
export function estimatedTotalHunksForTicket(state: GameState): number {
  return Math.ceil(state.sprint.hunksRequiredForTicket / effectiveHunkCredit(state));
}

/**
 * Effective pending hunk queue cap per lane for Agent/Swarm auto-prompting.
 * Starts at 2 and scales up to 6 via Merge Queue and Context Boost / Bigger Hunks.
 */
export function effectiveAgentQueueCap(state: GameState): number {
  const cfg = DOPAMINE_TUNING.agentQueue;
  const mergeBonus = Math.trunc(sumUpgradeEffect(state, "merge_queue_slots"));
  const contextBonus = Math.floor(sumUpgradeEffect(state, "lines_per_hunk") / cfg.linesUpgradeStep);
  return Math.min(cfg.maxCap, Math.max(cfg.baseCap, cfg.baseCap + mergeBonus + contextBonus));
}

/**
 * Act 3 Resume Multiplier applied after Job Hop (x1.0 before first hop; scales all Act 3 ARR
 * by 1 + 0.6 * log10(max(10, lifetimeArr)) so Act 3 opens stronger than Act 2 ended).
 */
export function effectiveResumeMultiplier(state: GameState): number {
  if (state.prestige.hops <= 0) return 1;
  const cfg = DOPAMINE_TUNING.jobHop;
  const base = Math.max(cfg.resumeMinLifetimeArr, state.prestige.lifetimeArr);
  return 1 + cfg.resumeLogCoefficient * Math.log10(base);
}

/** Effective LGTM streak cash multiplier (1.0x base up to 1 + lgtmStreakBonusMax). */
export function effectiveLgtmStreakMultiplier(state: GameState): number {
  const eco = CORE_TUNING.economy;
  const streakBonus = Math.min(
    eco.lgtmStreakBonusMax,
    state.stats.lgtmStreak * eco.lgtmStreakBonusPerStep,
  );
  return 1 + streakBonus;
}

/** Effective Flow State duration including Deep Focus upgrades. */
export function effectiveFlowDurationSec(state: GameState): Seconds {
  return seconds(EVENTS_TUNING.flow.baseDurationSec + sumUpgradeEffect(state, "flow_duration_sec"));
}

/** Effective Flow meter gain per commit including Coffee Pot and Focus Filter upgrades. */
export function effectiveFlowMeterPerCommit(state: GameState): Ratio {
  const mult = 1 + sumUpgradeEffect(state, "flow_fill_pct");
  return ratio(CORE_TUNING.commit.flowMeterPerCommit * mult);
}

/** Effective Postmortem Lessons payout scaled by Postmortem Doc upgrades. */
export function effectiveIncidentLessons(state: GameState, tier: MttrTierDef): Lessons {
  const mult = 1 + sumUpgradeEffect(state, "postmortem_lessons_mult");
  return lessons(Math.max(1, Math.round(tier.lessonsReward * mult)));
}

/** Returns true if the player owns the Practice upgrade matching a PracticeCatcherId. */
export function ownsPracticeCatcher(state: GameState, catcherId: PracticeCatcherId): boolean {
  return (state.upgrades.practices[catcherId] ?? 0) > 0;
}
