/**
 * Pure, DOM-free upgrade selectors for the Upgrades panel and the Quick-Buy strip, over the unified
 * V1 catalog (all 54 upgrades across Acts 1-3; later-act rows show as Locked until reached).
 */
import { ALL_UPGRADES, getModelDef, getUpgradeCopy, getUpgradeDef } from "../core/content/catalog";
import type { V1UpgradeDef as UpgradeDef } from "../core/content/catalog";
import type { UpgradeCopyDef, UpgradeCurrency } from "../core/content/schemas";
import type { CareerLevel, UpgradeCategory } from "../core/domain-types";
import type { GameState } from "../core/state";
import { formatUpgradeEffectText } from "./format";

/** Buy-state bucket of a row; also the `data-afford` value (`maxed` rows sort last). */
export type UpgradeRowStatus = "yes" | "no" | "locked" | "maxed";

/** One fully-derived upgrade row (everything the panel needs to render it). */
export interface UpgradeRow {
  readonly def: UpgradeDef;
  readonly copy: UpgradeCopyDef;
  readonly name: string;
  readonly effectText: string;
  readonly flavor: string;
  readonly level: number;
  readonly cost: number;
  readonly affordable: boolean;
  readonly locked: boolean;
  readonly maxed: boolean;
  readonly status: UpgradeRowStatus;
  /** Saved fraction of the price, 0..1 (1 when affordable or maxed, 0 when locked). */
  readonly progress: number;
  /** Seconds until affordable at the current passive income; 0 when affordable, null when unknown. */
  readonly etaSec: number | null;
  /** Short reason shown next to a lock (`Act 2`, `Mid level`, `Needs Plus Plan`); empty when unlocked. */
  readonly lockReason: string;
}

/** Result of simulating Buy All: how many purchases and their summed price. */
export interface BuyAllPlan {
  readonly count: number;
  readonly total: number;
}

/** Category order used by tabs, Next Buy tie-breaks and the Quick-Buy strip. */
export const UPGRADE_CATEGORIES = [
  "tools",
  "skills",
  "practices",
] as const satisfies readonly UpgradeCategory[];

const CAREER_RANK: Readonly<Record<CareerLevel, number>> = { junior: 0, mid: 1, senior: 2 };
const CAREER_LABEL: Readonly<Record<CareerLevel, string>> = {
  junior: "Junior",
  mid: "Mid level",
  senior: "Senior",
};
const STATUS_RANK: Readonly<Record<UpgradeRowStatus, number>> = {
  yes: 0,
  no: 1,
  locked: 2,
  maxed: 3,
};
const MAX_PLAN_STEPS = 1000;

type LevelOf = (category: UpgradeCategory, upgradeId: string) => number;

/**
 * Price of the next level when `level` levels are owned:
 * `base = max(1, round(baseCost))`, then each level is at least 1 more than the previous one.
 */
export function upgradeCost(
  def: Pick<UpgradeDef, "baseCost" | "costGrowth">,
  level: number,
): number {
  const base = Math.max(1, Math.round(def.baseCost));
  if (level <= 0 || def.costGrowth <= 1) return base;
  let cost = base;
  for (let step = 1; step <= level; step += 1) {
    cost = Math.max(cost + 1, Math.round(def.baseCost * def.costGrowth ** step));
  }
  return cost;
}

/** Current balance of an upgrade currency. */
export function currencyBalance(state: GameState, currency: UpgradeCurrency): number {
  const balances: Readonly<Record<UpgradeCurrency, number>> = {
    dollars: state.currencies.dollars,
    xp: state.currencies.xp,
    lessons: state.currencies.lessons,
  };
  return balances[currency];
}

/** Passive income per second for a currency (only dollars accrue passively). */
export function incomeRate(state: GameState, currency: UpgradeCurrency): number {
  return currency === "dollars" ? state.product.dollarsPerSec : 0;
}

function stateLevels(state: GameState): LevelOf {
  return (category, upgradeId) => state.upgrades[category][upgradeId] ?? 0;
}

/** Owned level of an upgrade (0 when never bought). */
export function upgradeLevel(state: GameState, def: Pick<UpgradeDef, "id" | "category">): number {
  return stateLevels(state)(def.category, def.id);
}

function prerequisiteOwned(def: UpgradeDef, levelOf: LevelOf): boolean {
  const prerequisiteId = def.prerequisiteId;
  if (prerequisiteId === undefined) return true;
  const prerequisite = getUpgradeDef(prerequisiteId);
  if (prerequisite) return levelOf(prerequisite.category, prerequisiteId) > 0;
  return UPGRADE_CATEGORIES.some((category) => levelOf(category, prerequisiteId) > 0);
}

function lockReasonWith(state: GameState, def: UpgradeDef, levelOf: LevelOf): string {
  if (def.act > state.clock.act) return `Act ${String(def.act)}`;
  if (CAREER_RANK[state.clock.careerLevel] < CAREER_RANK[def.requiredCareerLevel]) {
    return CAREER_LABEL[def.requiredCareerLevel];
  }
  if (!prerequisiteOwned(def, levelOf)) {
    const prerequisiteId = def.prerequisiteId ?? "";
    return `Needs ${getUpgradeCopy(prerequisiteId)?.name ?? prerequisiteId}`;
  }
  if (
    def.unlocksModelId !== undefined &&
    !state.model.availableModelIds.includes(def.unlocksModelId)
  ) {
    const model = getModelDef(def.unlocksModelId);
    return model ? `Ship ${String(model.unlockAfterTickets)} PRs` : "Locked";
  }
  return "";
}

/** True when career level, act and prerequisite all allow buying the upgrade. */
export function isUnlocked(state: GameState, def: UpgradeDef): boolean {
  return lockReasonWith(state, def, stateLevels(state)) === "";
}

/** True when the upgrade is at its max level. */
export function isMaxed(state: GameState, def: UpgradeDef): boolean {
  return upgradeLevel(state, def) >= def.maxLevel;
}

/** Seconds until `balance` reaches `cost` at `ratePerSec`; 0 when already affordable, null without income. */
export function etaSec(cost: number, balance: number, ratePerSec: number): number | null {
  if (balance >= cost) return 0;
  if (!(ratePerSec > 0)) return null;
  return (cost - balance) / ratePerSec;
}

function rowStatus(maxed: boolean, locked: boolean, affordable: boolean): UpgradeRowStatus {
  if (maxed) return "maxed";
  if (locked) return "locked";
  return affordable ? "yes" : "no";
}

function savedFraction(status: UpgradeRowStatus, balance: number, cost: number): number {
  if (status === "maxed" || status === "yes") return 1;
  if (status === "locked" || cost <= 0) return 0;
  return Math.min(1, Math.max(0, balance / cost));
}

function copyFor(def: UpgradeDef): UpgradeCopyDef {
  return getUpgradeCopy(def.id) ?? { name: def.id, effectText: "", flavorLine: "" };
}

/** Derives one row for an upgrade definition. */
export function buildUpgradeRow(state: GameState, def: UpgradeDef): UpgradeRow {
  const copy = copyFor(def);
  const level = upgradeLevel(state, def);
  const maxed = level >= def.maxLevel;
  const lockReason = maxed ? "" : lockReasonWith(state, def, stateLevels(state));
  const locked = lockReason !== "";
  const cost = upgradeCost(def, level);
  const balance = currencyBalance(state, def.currency);
  const affordable = !locked && !maxed && balance >= cost;
  const status = rowStatus(maxed, locked, affordable);
  const waiting = status === "no" || status === "yes";
  return {
    def,
    copy,
    name: copy.name,
    effectText: copy.effectText ? formatUpgradeEffectText(def, copy) : "",
    flavor: copy.flavorLine,
    level,
    cost,
    affordable,
    locked,
    maxed,
    status,
    progress: savedFraction(status, balance, cost),
    etaSec: waiting ? etaSec(cost, balance, incomeRate(state, def.currency)) : null,
    lockReason,
  };
}

function compareRows(a: UpgradeRow, b: UpgradeRow): number {
  const byStatus = STATUS_RANK[a.status] - STATUS_RANK[b.status];
  return byStatus === 0 ? a.cost - b.cost : byStatus;
}

/** Catalog for a category up to `maxAct` (later acts stay out of sight until reached), in authored order. */
export function categoryDefs(category: UpgradeCategory, maxAct = 3): readonly UpgradeDef[] {
  return ALL_UPGRADES.filter((def) => def.category === category && def.act <= maxAct);
}

/** Rows sorted Affordable (cheapest first) → Saving up (cheapest first) → Locked → Maxed. */
export function buildUpgradeRows(
  state: GameState,
  category: UpgradeCategory,
): readonly UpgradeRow[] {
  return categoryDefs(category, state.clock.act)
    .map((def) => buildUpgradeRow(state, def))
    .sort(compareRows);
}

/** Number of affordable upgrades in a category (tab badge). */
export function affordableCount(state: GameState, category: UpgradeCategory): number {
  return buildUpgradeRows(state, category).filter((row) => row.affordable).length;
}

function rankCandidates(rows: readonly UpgradeRow[]): readonly UpgradeRow[] {
  const affordable = rows.filter((row) => row.affordable).sort((a, b) => a.cost - b.cost);
  const saving = rows.filter((row) => row.status === "no").sort((a, b) => b.progress - a.progress);
  return [...affordable, ...saving];
}

/** Best purchase in one category: cheapest affordable, else the closest-to-affordable. */
export function nextBuyInCategory(state: GameState, category: UpgradeCategory): UpgradeRow | null {
  return rankCandidates(buildUpgradeRows(state, category))[0] ?? null;
}

/** Top `count` Quick-Buy candidates across `categories` (first one is the Next Upgrade). */
export function topQuickBuys(
  state: GameState,
  count: number,
  categories: readonly UpgradeCategory[] = UPGRADE_CATEGORIES,
): readonly UpgradeRow[] {
  const rows = categories.flatMap((category) => buildUpgradeRows(state, category));
  return rankCandidates(rows).slice(0, Math.max(0, count));
}

/** Cheapest affordable upgrade across `categories`, else the closest-to-affordable one. */
export function nextBuy(
  state: GameState,
  categories: readonly UpgradeCategory[] = UPGRADE_CATEGORIES,
): UpgradeRow | null {
  return topQuickBuys(state, 1, categories)[0] ?? null;
}

function cheapestPurchase(
  state: GameState,
  defs: readonly UpgradeDef[],
  levelOf: LevelOf,
  budget: ReadonlyMap<UpgradeCurrency, number>,
): { readonly def: UpgradeDef; readonly cost: number } | null {
  let best: { readonly def: UpgradeDef; readonly cost: number } | null = null;
  for (const def of defs) {
    const level = levelOf(def.category, def.id);
    if (level >= def.maxLevel || lockReasonWith(state, def, levelOf) !== "") continue;
    const cost = upgradeCost(def, level);
    const fits = cost <= (budget.get(def.currency) ?? 0);
    if (fits && (best === null || cost < best.cost)) best = { def, cost };
  }
  return best;
}

/** Simulates Buy All: repeatedly buys the cheapest purchasable level while the money lasts. */
export function buyAllPlan(state: GameState, category: UpgradeCategory): BuyAllPlan {
  const defs = categoryDefs(category, state.clock.act);
  const bought = new Map<string, number>();
  const base = stateLevels(state);
  const levelOf: LevelOf = (cat, id) =>
    base(cat, id) + (cat === category ? (bought.get(id) ?? 0) : 0);
  const budget = new Map<UpgradeCurrency, number>(
    (["dollars", "xp", "lessons"] as const).map((currency) => [
      currency,
      currencyBalance(state, currency),
    ]),
  );
  let count = 0;
  let total = 0;
  for (let step = 0; step < MAX_PLAN_STEPS; step += 1) {
    const pick = cheapestPurchase(state, defs, levelOf, budget);
    if (pick === null) break;
    bought.set(pick.def.id, (bought.get(pick.def.id) ?? 0) + 1);
    budget.set(pick.def.currency, (budget.get(pick.def.currency) ?? 0) - pick.cost);
    count += 1;
    total += pick.cost;
  }
  return { count, total };
}
