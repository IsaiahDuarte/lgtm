/** Pure label helpers for upgrade prices, ETAs and accessible names (no DOM). */
import type { UpgradeCurrency } from "../core/content/schemas";
import type { UpgradeCategory } from "../core/domain-types";
import { formatCountdown, formatDollars, formatNumber } from "./format";
import type { UpgradeRow } from "./upgrade-model";

const ETA_CAP_SEC = 99 * 3600;

function lessonsText(amount: number): string {
  return `${formatNumber(amount)} ${amount === 1 ? "Lesson" : "Lessons"}`;
}

/** One plain-English line under the Upgrades tabs: what the currency is and what it buys. */
export const CATEGORY_EXPLAINERS: Readonly<Record<UpgradeCategory, string>> = {
  tools: "Spend $ on faster AI, bigger token cap & auto\u2011shipping",
  skills: "Earned by reviewing & shipping · boosts review & speed",
  practices: "Earned from incidents · blocks bugs automatically",
};

/** Compact currency glyph shown beside prices and on the Quick-Buy: `$`, `XP`, `L`. */
export const CURRENCY_GLYPHS: Readonly<Record<UpgradeCurrency, string>> = {
  dollars: "$",
  xp: "XP",
  lessons: "L",
};

/** Price or balance with its unit spelled out: `$9.8K`, `120 XP`, `1 Lesson`, `18 Lessons`. */
export function formatPrice(cost: number, currency: UpgradeCurrency): string {
  if (currency === "dollars") return formatDollars(cost);
  if (currency === "xp") return `${formatNumber(cost)} XP`;
  return lessonsText(cost);
}

/** Spoken price for aria-labels: `$9.8K`, `120 XP`, `18 Lessons` (same words as the visible text). */
export function spokenPrice(cost: number, currency: UpgradeCurrency): string {
  return formatPrice(cost, currency);
}

/** Bare countdown for tight spots (`0:34`, `99h+`); empty when there is no passive income. */
export function formatEtaShort(etaSec: number | null): string {
  if (etaSec === null || etaSec <= 0) return "";
  return etaSec > ETA_CAP_SEC ? "99h+" : formatCountdown(etaSec);
}

/** ETA phrase (`in 0:34`, `in 99h+`); empty when there is no passive income. */
export function formatEta(etaSec: number | null): string {
  const short = formatEtaShort(etaSec);
  return short ? `in ${short}` : "";
}

/** Plain lock line: `Needs Act 2`, `Needs Mid level`, `Buy Plus Plan first`. */
export function plainLockReason(reason: string): string {
  const prerequisite = /^Needs (.+)$/.exec(reason)?.[1];
  if (prerequisite !== undefined) return `Buy ${prerequisite} first`;
  return reason === "" ? "Locked" : `Needs ${reason}`;
}

/** Subtle row level: `MAX`, `3/15`, or empty for a one-time upgrade not yet bought. */
export function levelBadge(row: UpgradeRow): string {
  if (row.maxed) return "MAX";
  if (row.def.maxLevel <= 1) return "";
  return `${String(row.level)}/${String(row.def.maxLevel)}`;
}

/** Next level as a quick-buy tag: `New` for a first purchase, then `Lv 2`, `Lv 3`, … */
export function nextLevelTag(row: UpgradeRow): string {
  return row.level === 0 ? "New" : `Lv ${String(row.level + 1)}`;
}

function withEffect(text: string, row: UpgradeRow): string {
  return row.effectText ? `${text}. ${row.effectText}` : text;
}

/** Accessible name of a whole upgrade card for every buy state. */
export function upgradeCardLabel(row: UpgradeRow): string {
  const price = spokenPrice(row.cost, row.def.currency);
  if (row.status === "maxed") return withEffect(`${row.name}: owned, max level`, row);
  if (row.status === "locked") {
    return withEffect(`${row.name}: locked, ${plainLockReason(row.lockReason)}`, row);
  }
  if (row.status === "yes") {
    const hold = row.def.maxLevel > 1 ? ". Hold to keep buying" : "";
    return `${withEffect(`Buy ${row.name} for ${price}`, row)}${hold}`;
  }
  const eta = formatEta(row.etaSec);
  const saved = `${String(Math.floor(row.progress * 100))} percent saved`;
  return withEffect(`${row.name}: ${price}, ${eta ? `affordable ${eta}` : saved}`, row);
}

/** Accessible name of the Next Upgrade quick-buy button. */
export function nextBuyLabel(row: UpgradeRow): string {
  const price = spokenPrice(row.cost, row.def.currency);
  const play = row.def.changesPlay ? " Changes how you play." : "";
  if (row.affordable)
    return `Next upgrade: ${row.name}, ${price}. Tap to buy, hold to keep buying.${play}`;
  const eta = formatEta(row.etaSec);
  return `Saving up for ${row.name}, ${price}${eta ? `, affordable ${eta}` : ""}.${play}`;
}

/** Visible Buy max text: `Buy max (+3)` when affordable, `Buy max` when nothing is affordable. */
export function buyAllText(count: number): string {
  return count > 0 ? `Buy max (+${String(count)})` : "Buy max";
}

/** Accessible name of the Buy max button. */
export function buyAllLabel(count: number, total: number, currency: UpgradeCurrency): string {
  if (count <= 0) return "Buy max: nothing affordable right now";
  const items = count === 1 ? "1 item" : `${String(count)} items`;
  return `Buy max: buys cheapest first while funds last, ${items} for ${spokenPrice(total, currency)}`;
}
