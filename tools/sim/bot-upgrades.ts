import type { Command } from "../../src/core/commands";
import { ALL_UPGRADES } from "../../src/core/content/catalog";
import type { V1UpgradeDef } from "../../src/core/content/catalog";
import type { UpgradeCategory } from "../../src/core/domain-types";
import { canAffordUpgrade, isUpgradeUnlocked } from "../../src/core/economy/upgrades";
import { getUpgradeLevel, upgradeCost } from "../../src/core/formulas";
import { getDerivedStats } from "../../src/core/selectors/selectors";
import type { DerivedStatsSnapshot } from "../../src/core/selectors/selectors";
import type { GameState } from "../../src/core/state";
import type { PersonalityConfig } from "./types";

const CATEGORIES: readonly UpgradeCategory[] = ["tools", "skills", "practices"];
const UPGRADES_BY_CATEGORY: Readonly<Record<UpgradeCategory, readonly V1UpgradeDef[]>> = {
  tools: ALL_UPGRADES.filter((def) => def.category === "tools"),
  skills: ALL_UPGRADES.filter((def) => def.category === "skills"),
  practices: ALL_UPGRADES.filter((def) => def.category === "practices"),
};

const EARLY_NO_HOLD_WINDOW_SEC = 35;
const SAVE_LOOKAHEAD_SEC = 18;
const SAVE_PROGRESS_THRESHOLD = 0.6;
const OVERLOAD_SERVER_BONUS = 140;
const TOKEN_STARVATION_BONUS = 45;
const DEFAULT_WEIGHT = 50;

/** Optional behavior overrides when picking upgrades during a full 3-act campaign run. */
export interface PickUpgradeOptions {
  readonly skipSkills?: boolean;
  readonly minGameChangerWeight?: number;
  readonly allowAffordableGameChangers?: boolean;
}

function findNextGameChangerToolCost(
  state: GameState,
  config: PersonalityConfig,
  minWeight: number,
): number | null {
  let cheapestCost: number | null = null;
  for (const def of UPGRADES_BY_CATEGORY.tools) {
    if (!def.changesPlay) continue;
    const weight = config.upgradeWeights[def.id] ?? DEFAULT_WEIGHT;
    if (weight < minWeight) continue;
    const level = getUpgradeLevel(state, def);
    if (level >= def.maxLevel || !isUpgradeUnlocked(state, def)) continue;
    const cost = upgradeCost(def, level);
    if (state.currencies.dollars >= cost) continue;
    if (cheapestCost === null || cost < cheapestCost) {
      cheapestCost = cost;
    }
  }
  return cheapestCost;
}

function shouldSaveForGameChanger(
  state: GameState,
  stats: DerivedStatsSnapshot,
  targetCost: number | null,
): boolean {
  if (targetCost === null) return false;
  if (state.clock.elapsedSec < EARLY_NO_HOLD_WINDOW_SEC) return false;
  const dollars = state.currencies.dollars;
  if (dollars >= targetCost * SAVE_PROGRESS_THRESHOLD) return true;
  const incomePerSec = stats.dollarsPerSec;
  return incomePerSec > 0 && targetCost - dollars <= incomePerSec * SAVE_LOOKAHEAD_SEC;
}

function isTokenPlanUpgrade(id: string): boolean {
  return id === "plus_plan" || id === "pro_plan" || id === "max_plan" || id === "enterprise_plan";
}

function scoreUpgrade(
  state: GameState,
  stats: DerivedStatsSnapshot,
  def: V1UpgradeDef,
  cost: number,
  config: PersonalityConfig,
): number {
  const baseWeight = config.upgradeWeights[def.id] ?? DEFAULT_WEIGHT;
  let bonus = def.changesPlay ? 25 : 0;
  if (
    (def.id === "more_servers" || def.id === "cloud_autoscale") &&
    state.product.users >= stats.serverCapacity * 0.85
  ) {
    bonus += OVERLOAD_SERVER_BONUS;
  }
  if (isTokenPlanUpgrade(def.id) && state.currencies.tokens < stats.promptTokenCost * 2) {
    bonus += TOKEN_STARVATION_BONUS;
  }
  return baseWeight + bonus - Math.log10(Math.max(1, cost)) * 4;
}

/** Returns true when at least one unlocked, non-maxed upgrade is affordable in any category. */
export function hasAnyAffordableUpgrade(state: GameState): boolean {
  for (const def of ALL_UPGRADES) {
    if (canAffordUpgrade(state, def)) return true;
  }
  return false;
}

/** Selects the highest-priority affordable BuyUpgrade command for a personality, or null. */
export function pickBestUpgradeCommand(
  state: GameState,
  config: PersonalityConfig,
  options: PickUpgradeOptions = {},
): Command | null {
  const stats = getDerivedStats(state);
  const nextCost = findNextGameChangerToolCost(state, config, options.minGameChangerWeight ?? 0);
  const holdTools = shouldSaveForGameChanger(state, stats, nextCost);
  let bestDef: V1UpgradeDef | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  let bestCost = Number.POSITIVE_INFINITY;

  for (const category of CATEGORIES) {
    if (category === "skills" && options.skipSkills === true) continue;
    const allowGc = options.allowAffordableGameChangers === true;
    if (category === "tools" && holdTools && !allowGc) continue;
    for (const def of UPGRADES_BY_CATEGORY[category]) {
      if (category === "tools" && holdTools && !def.changesPlay) continue;
      if (!canAffordUpgrade(state, def)) continue;
      const cost = upgradeCost(def, getUpgradeLevel(state, def));
      const score = scoreUpgrade(state, stats, def, cost, config);
      if (score > bestScore || (score === bestScore && cost < bestCost)) {
        bestScore = score;
        bestCost = cost;
        bestDef = def;
      }
    }
  }

  if (bestDef === null) return null;
  return { type: "BuyUpgrade", category: bestDef.category, upgradeId: bestDef.id };
}
