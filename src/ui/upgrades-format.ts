/** Pure label helpers for upgrade prices, ETAs and accessible names (no DOM). */
import type { UpgradeCurrency } from "../core/content/schemas";
import { formatCountdown, formatDollars, formatNumber } from "./format";
import type { UpgradeRow } from "./upgrade-model";

const ETA_CAP_SEC = 99 * 3600;

const CURRENCY_WORDS: Readonly<Record<UpgradeCurrency, string>> = {
  dollars: "dollars",
  xp: "XP",
  lessons: "lessons",
};

/** Visible price text: `$9.8K`, `120 XP`, `18` (lessons carry a book glyph next to the number). */
export function formatPrice(cost: number, currency: UpgradeCurrency): string {
  if (currency === "dollars") return formatDollars(cost);
  if (currency === "xp") return `${formatNumber(cost)} XP`;
  return formatNumber(cost);
}

/** Spoken price for aria-labels: `$9.8K`, `120 XP`, `18 lessons`. */
export function spokenPrice(cost: number, currency: UpgradeCurrency): string {
  if (currency === "dollars") return formatDollars(cost);
  return `${formatNumber(cost)} ${CURRENCY_WORDS[currency]}`;
}

/** Compact ETA (`in 0:34`, `in 99h+`); empty when there is no passive income. */
export function formatEta(etaSec: number | null): string {
  if (etaSec === null || etaSec <= 0) return "";
  if (etaSec > ETA_CAP_SEC) return "in 99h+";
  return `in ${formatCountdown(etaSec)}`;
}

/** Accessible name of a row's price button for every buy state. */
export function priceButtonLabel(row: UpgradeRow): string {
  const price = spokenPrice(row.cost, row.def.currency);
  if (row.status === "maxed") return `${row.name}: maxed out`;
  if (row.status === "locked") return `${row.name}: locked, ${row.lockReason}`;
  if (row.status === "yes") return `Buy ${row.name} for ${price}`;
  const eta = formatEta(row.etaSec);
  const saved = `${String(Math.floor(row.progress * 100))} percent saved`;
  return eta ? `${row.name}: ${price}, affordable ${eta}` : `${row.name}: ${price}, ${saved}`;
}

/** Accessible name of the Next Buy CTA. */
export function nextBuyLabel(row: UpgradeRow): string {
  const price = spokenPrice(row.cost, row.def.currency);
  const play = row.def.changesPlay ? " Changes how you play." : "";
  if (row.affordable) return `Next buy: ${row.name}, ${price}.${play}`;
  const eta = formatEta(row.etaSec);
  return `Saving up for ${row.name}, ${price}${eta ? `, affordable ${eta}` : ""}.${play}`;
}

/** Small caption above the Next Buy name. */
export function nextBuyCaption(row: UpgradeRow): string {
  const base = row.affordable ? "Next buy" : "Saving up";
  const eta = row.affordable ? "" : formatEta(row.etaSec);
  const parts = [base, row.def.changesPlay ? "changes play" : "", eta].filter(Boolean);
  return parts.join(" · ");
}

/** Accessible name of the Buy all ghost button. */
export function buyAllLabel(count: number, total: number, currency: UpgradeCurrency): string {
  const items = count === 1 ? "1 item" : `${String(count)} items`;
  return `Buy all: buys cheapest first while money lasts, ${items} for ${spokenPrice(total, currency)}`;
}
