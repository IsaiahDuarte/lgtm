import type { Command } from "../../src/core/commands";
import type { UpgradeCategory } from "../../src/core/domain-types";
import { getDerivedStats, getUpgradeListForCategory } from "../../src/core/selectors/selectors";
import type { UpgradeListEntry } from "../../src/core/selectors/selectors";
import type { GameState } from "../../src/core/state";
import type { PersonalityConfig } from "./types";

const CATEGORIES: readonly UpgradeCategory[] = ["tools", "skills", "practices"];
const EARLY_NO_HOLD_WINDOW_SEC = 35;
const SAVE_LOOKAHEAD_SEC = 18;
const SAVE_PROGRESS_THRESHOLD = 0.6;
const OVERLOAD_SERVER_BONUS = 140;
const TOKEN_STARVATION_BONUS = 45;
const DEFAULT_WEIGHT = 50;

function findNextGameChangerTool(tools: readonly UpgradeListEntry[]): UpgradeListEntry | null {
  let cheapest: UpgradeListEntry | null = null;
  for (const entry of tools) {
    if (!entry.unlocked || entry.maxed || entry.affordable) continue;
    if (!entry.def.changesPlay || entry.nextCost === null) continue;
    if (cheapest === null || entry.nextCost < (cheapest.nextCost ?? Number.POSITIVE_INFINITY)) {
      cheapest = entry;
    }
  }
  return cheapest;
}

function shouldSaveForGameChanger(state: GameState, target: UpgradeListEntry | null): boolean {
  if (target === null || target.nextCost === null) return false;
  if (state.clock.elapsedSec < EARLY_NO_HOLD_WINDOW_SEC) return false;
  const cost = target.nextCost;
  const dollars = state.currencies.dollars;
  if (dollars >= cost * SAVE_PROGRESS_THRESHOLD) return true;
  const incomePerSec = getDerivedStats(state).dollarsPerSec;
  return incomePerSec > 0 && cost - dollars <= incomePerSec * SAVE_LOOKAHEAD_SEC;
}

function scoreEntry(state: GameState, entry: UpgradeListEntry, config: PersonalityConfig): number {
  const baseWeight = config.upgradeWeights[entry.def.id] ?? DEFAULT_WEIGHT;
  const stats = getDerivedStats(state);
  let bonus = entry.def.changesPlay ? 25 : 0;
  if (entry.def.id === "more_servers" && state.product.users >= stats.serverCapacity * 0.85) {
    bonus += OVERLOAD_SERVER_BONUS;
  }
  if (
    (entry.def.id === "plus_plan" || entry.def.id === "pro_plan") &&
    state.currencies.tokens < stats.promptTokenCost * 2
  ) {
    bonus += TOKEN_STARVATION_BONUS;
  }
  const cost = Math.max(1, entry.nextCost ?? 1);
  return baseWeight + bonus - Math.log10(cost) * 4;
}

/** Returns true when at least one unlocked, non-maxed upgrade is affordable in any category. */
export function hasAnyAffordableUpgrade(state: GameState): boolean {
  for (const category of CATEGORIES) {
    const list = getUpgradeListForCategory(state, category);
    if (list.some((entry) => entry.affordable)) return true;
  }
  return false;
}

/** Selects the highest-priority affordable BuyUpgrade command for a personality, or null. */
export function pickBestUpgradeCommand(
  state: GameState,
  config: PersonalityConfig,
): Command | null {
  const tools = getUpgradeListForCategory(state, "tools");
  const holdTools = shouldSaveForGameChanger(state, findNextGameChangerTool(tools));
  let bestEntry: UpgradeListEntry | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const category of CATEGORIES) {
    if (category === "tools" && holdTools) continue;
    const list = category === "tools" ? tools : getUpgradeListForCategory(state, category);
    for (const entry of list) {
      if (!entry.affordable) continue;
      const score = scoreEntry(state, entry, config);
      if (score > bestScore) {
        bestScore = score;
        bestEntry = entry;
      }
    }
  }

  if (bestEntry === null) return null;
  return {
    type: "BuyUpgrade",
    category: bestEntry.def.category,
    upgradeId: bestEntry.def.id,
  };
}
