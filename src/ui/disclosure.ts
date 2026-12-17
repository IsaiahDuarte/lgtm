/**
 * Progressive-disclosure rules for the chrome (pure, DOM-free): which upgrade categories have been
 * revealed (and so get a tab and count toward the Upgrades badge). Nothing unactionable appears.
 */
import type { UpgradeCategory } from "../core/domain-types";
import type { GameState } from "../core/state";
import { UPGRADE_CATEGORIES } from "./upgrade-model";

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
