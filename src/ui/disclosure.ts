/**
 * Progressive-disclosure rules for the chrome (pure, DOM-free): which upgrade categories have been
 * revealed and which Quick-Buy slots are worth showing. Nothing the player cannot act on yet appears.
 */
import type { UpgradeCategory } from "../core/domain-types";
import type { GameState } from "../core/state";
import type { UpgradeRow } from "./upgrade-model";
import { topQuickBuys, UPGRADE_CATEGORIES } from "./upgrade-model";

function ownsAny(levels: Readonly<Partial<Record<string, number>>>): boolean {
  return Object.values(levels).some((level) => (level ?? 0) > 0);
}

/** Tools are always revealed; Skills once you hold XP, Practices once you hold Lessons (or own one). */
export function isCategoryRevealed(state: GameState, category: UpgradeCategory): boolean {
  if (category === "tools") return true;
  if (category === "skills") return state.currencies.xp > 0 || ownsAny(state.upgrades.skills);
  return state.currencies.lessons > 0 || ownsAny(state.upgrades.practices);
}

/** Revealed categories in tab order. */
export function revealedCategories(state: GameState): readonly UpgradeCategory[] {
  return UPGRADE_CATEGORIES.filter((category) => isCategoryRevealed(state, category));
}

/** Keeps the active tab on a revealed category (falls back to Tools after slot switch/reset). */
export function clampSelectedCategory(
  state: GameState,
  selected: UpgradeCategory,
): UpgradeCategory {
  return isCategoryRevealed(state, selected) ? selected : "tools";
}

/**
 * Quick-Buy picks: every affordable candidate (up to `count`); with nothing affordable, the single
 * closest one, and only once the player has earned money (never a wall of prices at second 0).
 */
export function quickBuyPicks(state: GameState, count: number): readonly UpgradeRow[] {
  const top = topQuickBuys(state, count);
  const affordable = top.filter((row) => row.affordable);
  if (affordable.length > 0) return affordable;
  const hasEarned = state.currencies.dollars > 0 || state.stats.ticketsShipped > 0;
  return hasEarned ? top.slice(0, 1) : [];
}
