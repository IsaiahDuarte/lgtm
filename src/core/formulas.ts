import { invariant } from "./assert";
import { ACT23_TUNING } from "./content/act23/tuning-act23";
import { BUG_TYPES } from "./content/bugs";
import { ALL_UPGRADES, getModelDef } from "./content/catalog";
import type { V1UpgradeDef, V1UpgradeEffectKind } from "./content/catalog";
import { DOPAMINE_TUNING } from "./content/dopamine-tuning";
import { CORE_TUNING, EVENTS_TUNING } from "./content/events";
import { ACT1_MODELS } from "./content/models";
import type { ModelDef } from "./content/schemas";
import type { MttrTierDef } from "./content/tuning-schemas";
import type { LatentBug } from "./domain-types";
import {
  effectiveComboMultiplier,
  effectiveLgtmStreakMultiplier,
  getUpgradeLevel,
  sumUpgradeEffect,
} from "./formulas-dopamine";
import { effectivePromptTokenCostForModel } from "./formulas-tiers";
import {
  effectiveStanceBugMult,
  effectiveV6CashMultiplier,
  effectiveV6XpMultiplier,
} from "./formulas-v6";
import { getTicketDef } from "./progression/tickets";
import { DAY_DURATION_SEC } from "./state";
import type { GameState } from "./state";
import { dollars, ratio, tokens, users, xp } from "./units";
import type { Dollars, Ratio, Seconds, Tokens, Users, Xp } from "./units";

export { formatUpgradeEffect } from "./formulas-format";
export * from "./formulas-dopamine";
export {
  beatOverflow,
  effectiveBeat,
  effectiveLanesForModel,
  tierPerHunkWeight,
  tierSpeedTokPerSec,
  tierWeight,
} from "./formulas-tiers";

/** Category of review XP payout evaluated by effectiveReviewXp(). */
export type ReviewXpKind = "eagle_eye" | "clean" | "skim" | "queue";

/** Resolves the active ModelDef across all 5 V7 tiers, falling back to Tab-complete. */
export function activeModelDef(state: GameState): ModelDef {
  return getModelDef(state.model.activeModelId) ?? ACT1_MODELS[0];
}

/** Sums owned levels across all V1 upgrades matching an effectKind. */
export function sumUpgradeLevels(state: GameState, effectKind: V1UpgradeEffectKind): number {
  let total = 0;
  for (const def of ALL_UPGRADES) {
    if (def.effectKind === effectKind) total += getUpgradeLevel(state, def);
  }
  return total;
}

/** Returns true if at least one upgrade with the given effectKind is owned. */
export function hasUpgradeEffect(state: GameState, effectKind: V1UpgradeEffectKind): boolean {
  return sumUpgradeEffect(state, effectKind) > 0;
}

/**
 * Exponential upgrade cost curve (spec-v1.md §8).
 * Guarantees strictly rising integer costs for every level when `costGrowth > 1`.
 */
export function upgradeCost(def: V1UpgradeDef, currentLevel: number): number {
  invariant(
    Number.isInteger(currentLevel) && currentLevel >= 0,
    "currentLevel must be a non-negative integer",
  );
  const base = Math.max(1, Math.round(def.baseCost));
  if (def.costGrowth <= 1 || currentLevel === 0) return base;
  let cost = base;
  for (let level = 1; level <= currentLevel; level += 1) {
    const raw = Math.round(def.baseCost * def.costGrowth ** level);
    cost = Math.max(cost + 1, raw);
  }
  return cost;
}

/** Total cost of purchasing `levels` consecutive levels starting at `currentLevel`. */
export function bulkUpgradeCost(def: V1UpgradeDef, currentLevel: number, levels: number): number {
  invariant(Number.isInteger(levels) && levels >= 0, "levels must be a non-negative integer");
  let total = 0;
  for (let offset = 0; offset < levels; offset += 1) {
    total += upgradeCost(def, currentLevel + offset);
  }
  return total;
}

/** Effective token cap including Token Plan upgrades (spec-v1.md §4). */
export function effectiveTokenCap(state: GameState): Tokens {
  return tokens(CORE_TUNING.tokens.initialCap + sumUpgradeEffect(state, "token_cap"));
}

/** Effective token refill rate per second including Pro/Max/Enterprise Plan upgrades (spec-v1.md §4). */
export function effectiveTokenRefillPerSec(state: GameState): Tokens {
  const maxPlanRefill =
    (state.upgrades.tools["max_plan"] ?? 0) * ACT23_TUNING.tokens.maxPlanRefillPctPerLevel;
  const refillMult = 1 + sumUpgradeEffect(state, "token_refill_pct") + maxPlanRefill;
  return tokens(CORE_TUNING.tokens.initialRefillPerSec * refillMult);
}

/** Effective token cost of a single prompt after efficiency upgrades and Flow State (spec-v1.md §4, §5). */
export function effectivePromptTokenCost(state: GameState): Tokens {
  return effectivePromptTokenCostForModel(state, state.model.activeModelId);
}

/** Effective rendered lines per hunk (model base + Context Boost / Bigger Hunks). */
export function effectiveLinesPerHunk(state: GameState): number {
  const model = activeModelDef(state);
  return Math.max(1, Math.round(model.linesPerHunk + sumUpgradeEffect(state, "lines_per_hunk")));
}

/** Effective probability a newly streamed hunk contains a bug (0 during active Golden Prompt; x2 in YOLO). */
export function effectiveBugChance(state: GameState): Ratio {
  const activeEvent = state.events.activeEvent;
  if (activeEvent?.kind === "golden_prompt" && activeEvent.phase === "active") {
    return ratio(activeModelDef(state).bugChance * EVENTS_TUNING.goldenPrompt.bugChanceMultiplier);
  }
  const reduction = Math.min(
    DOPAMINE_TUNING.bugRateReductionCap,
    sumUpgradeEffect(state, "bug_rate_reduction"),
  );
  const yoloMult = state.upgrades.toggles.yoloMode ? ACT23_TUNING.yolo.bugChanceMultiplier : 1;
  return ratio(
    activeModelDef(state).bugChance * (1 - reduction) * yoloMult * effectiveStanceBugMult(state),
  );
}

/** Effective XP awarded for a review action (spec-v1.md §2, §4). */
export function effectiveReviewXp(state: GameState, kind: ReviewXpKind): Xp {
  const eagleMult =
    (1 + sumUpgradeEffect(state, "eagle_eye_xp_mult")) * effectiveV6XpMultiplier(state);
  if (kind === "eagle_eye") return xp(Math.round(CORE_TUNING.review.eagleEyeBaseXp * eagleMult));
  if (kind === "queue") {
    const base = CORE_TUNING.review.eagleEyeBaseXp * CORE_TUNING.review.queueCatchXpMultiplier;
    return xp(Math.round(base * eagleMult));
  }
  if (kind === "skim") return xp(Math.round(CORE_TUNING.review.skimCatchBaseXp * eagleMult));
  const skimBonus =
    sumUpgradeLevels(state, "skim_accuracy") * CORE_TUNING.review.cleanReviewXpPerSkimLevel;
  return xp(
    Math.round((CORE_TUNING.review.cleanReviewBaseXp + skimBonus) * effectiveV6XpMultiplier(state)),
  );
}

/** Effective probability that Skim catches a bug in a hunk (spec-v1.md §2). */
export function effectiveSkimAccuracy(state: GameState): Ratio {
  const raw = CORE_TUNING.review.baseSkimCatchRate + sumUpgradeEffect(state, "skim_accuracy");
  return ratio(Math.min(CORE_TUNING.review.maxSkimCatchRate, raw));
}

/** Effective CI test coverage accounting for Unit Tests upgrades and escaped deleted_tests debt. */
export function effectiveCiCoverage(state: GameState): Ratio {
  const raw =
    CORE_TUNING.pipeline.baseCiCoverage +
    sumUpgradeEffect(state, "ci_coverage") -
    state.prod.coverageDebt;
  return ratio(Math.min(CORE_TUNING.pipeline.maxCiCoverage, Math.max(0, raw)));
}

/** Effective server user capacity including More Servers and Cloud Auto-scale (spec-v1.md §4). */
export function effectiveServerCapacity(state: GameState): Users {
  const base = CORE_TUNING.economy.baseServerCapacity + sumUpgradeEffect(state, "server_capacity");
  const scaleMult = 1 + sumUpgradeEffect(state, "cloud_autoscale_pct");
  return users(Math.round(base * scaleMult));
}

/** Effective passive dollars/sec from ARR minus active rollbacks and overload penalty. */
export function effectiveDollarsPerSec(state: GameState): Dollars {
  let pausedArr = 0;
  for (const entry of state.prod.rolledBack) {
    if (entry.untilSec > state.clock.elapsedSec) {
      pausedArr += getTicketDef(entry.ticketId).baseArrReward;
    }
  }
  const activeArr = Math.max(0, state.product.arr - pausedArr);
  const basePerSec = activeArr / CORE_TUNING.economy.secondsPerGameYear;
  const isOverloaded = state.product.users > effectiveServerCapacity(state);
  const mult = isOverloaded ? 1 - CORE_TUNING.economy.overloadRevenuePenalty : 1;
  return dollars(Math.max(0, basePerSec * mult));
}

/** Filters prod.latentBugs to those eligible to fire at the current user count. */
export function eligibleLatentBugs(state: GameState): readonly LatentBug[] {
  return state.prod.latentBugs.filter((bug) => {
    const escape = BUG_TYPES[bug.bugType].escape;
    return escape.kind !== "threshold_incident" || state.product.users >= escape.minUsers;
  });
}

function fridayIncidentMultiplier(state: GameState): number {
  if (!state.upgrades.toggles.fridayDeploys) return 1;
  const dayIndex = Math.floor(state.clock.elapsedSec / DAY_DURATION_SEC);
  const isFriday =
    dayIndex % ACT23_TUNING.friday.dayCycleLength === ACT23_TUNING.friday.fridayDayIndex;
  return isFriday ? ACT23_TUNING.friday.incidentHazardMultiplier : 1;
}

/** Incident hazard rate lambda/min (spec-v1.md §5) with overload, Friday deploys, and Canary deploys. */
export function incidentHazardPerMin(state: GameState): number {
  if (state.product.users <= 0) return 0;
  const eligible = eligibleLatentBugs(state);
  if (eligible.length === 0) return 0;
  let severitySum = 0;
  for (const bug of eligible) {
    severitySum += EVENTS_TUNING.incident.severityWeights[bug.severity];
  }
  const scale = Math.sqrt(state.product.users / EVENTS_TUNING.incident.hazardUsersScale);
  const overloadMult =
    state.product.users > effectiveServerCapacity(state)
      ? CORE_TUNING.economy.overloadHazardMultiplier
      : 1;
  const canaryMult = Math.max(0, 1 - sumUpgradeEffect(state, "practice_canary_deploys"));
  const yoloHazardMult = state.upgrades.toggles.yoloMode
    ? ACT23_TUNING.yolo.incidentHazardMultiplier
    : 1;
  const base = EVENTS_TUNING.incident.hazardBasePerMin * severitySum * scale * overloadMult;
  return base * fridayIncidentMultiplier(state) * canaryMult * yoloHazardMult;
}

/** Resolves the MTTR tier entry from EVENTS_TUNING.incident.mttrTiers for an incident duration. */
export function resolveMttrTier(elapsedSec: Seconds): MttrTierDef {
  const tiers: readonly MttrTierDef[] = EVENTS_TUNING.incident.mttrTiers;
  for (const tier of tiers) {
    if (tier.maxMttrSec === undefined || elapsedSec <= tier.maxMttrSec) return tier;
  }
  const fallback = tiers[tiers.length - 1];
  invariant(fallback !== undefined, "EVENTS_TUNING.incident.mttrTiers must not be empty");
  return fallback;
}

/** Instant cash burst awarded when activating a Golden Prompt (spec-v1.md §5). */
export function goldenPromptBonusDollars(state: GameState): Dollars {
  const scaled = effectiveDollarsPerSec(state) * EVENTS_TUNING.goldenPrompt.bonusSecondsOfIncome;
  return dollars(Math.max(EVENTS_TUNING.goldenPrompt.minBonusDollars, Math.round(scaled)));
}

/** Effective lines inspected per ReviewStepLine tap; scales so upgraded Speed Reading stays <= 2-3 taps. */
export function effectiveLinesPerReviewTap(state: GameState): number {
  const speedLevels = sumUpgradeLevels(state, "review_speed_pct");
  const baseLinesPerTap = 1 + speedLevels;
  const cfg = DOPAMINE_TUNING.reviewTap;
  if (speedLevels < cfg.minSpeedLevelForCap) return baseLinesPerTap;
  const maxTaps = Math.max(
    cfg.minMaxTaps,
    cfg.baseMaxTaps - Math.floor(speedLevels / cfg.levelsPerTapReduction),
  );
  const renderedLines = Math.min(cfg.maxRenderedLines, effectiveLinesPerHunk(state));
  return Math.max(baseLinesPerTap, Math.ceil(renderedLines / maxTaps));
}

/** Hunk cash value multiplier from effectiveLinesPerHunk (1.0x at 1 line, scaling with Context Boost / models). */
export function effectiveHunkCodeValueMultiplier(state: GameState): number {
  const extraLines = Math.max(0, effectiveLinesPerHunk(state) - 1);
  return 1 + extraLines * CORE_TUNING.economy.hunkValueBonusPerExtraLine;
}

/** Immediate clicker cash bounty awarded on accepting a hunk (combo replaces legacy streak bonus). */
export function hunkAcceptBountyDollars(state: GameState, viaLgtm = false): Dollars {
  if (!viaLgtm) return dollars(0);
  const eco = CORE_TUNING.economy;
  const baseScaled = effectiveDollarsPerSec(state) * eco.hunkAcceptIncomeSeconds;
  const base = Math.max(eco.hunkAcceptMinDollars, Math.round(baseScaled));
  const streakOrCombo = Math.max(
    effectiveLgtmStreakMultiplier(state),
    effectiveComboMultiplier(state),
  );
  const mult =
    eco.lgtmBountyMultiplier *
    effectiveHunkCodeValueMultiplier(state) *
    streakOrCombo *
    effectiveV6CashMultiplier(state);
  return dollars(Math.max(eco.hunkAcceptMinDollars, Math.round(base * mult)));
}
