/** DOM builders for one upgrade row (`li.upg`) and its guarded per-frame updates. */
import { el, icon, writeAttr, writeHidden, writeStyle, writeText, button } from "./dom";
import type { UpgradeRow } from "./upgrade-model";
import { formatEta, formatPrice, priceButtonLabel } from "./upgrades-format";

/** Live row nodes plus the build key they were created for. */
export interface UpgradeRowView {
  readonly key: string;
  readonly element: HTMLLIElement;
  readonly price: HTMLButtonElement;
  readonly eta: HTMLElement;
}

/** Key that forces a fresh row node when it changes (buy state, level or price). */
export function upgradeRowKey(row: UpgradeRow): string {
  return `${row.def.id}:${row.status}:${String(row.level)}:${String(row.cost)}`;
}

function buildLevel(row: UpgradeRow): HTMLElement | null {
  if (row.locked) {
    const lv = el("span", "upg-lv");
    lv.append(icon("lock"), row.lockReason);
    return lv;
  }
  if (row.level <= 0) return null;
  return el(
    "span",
    "upg-lv",
    row.maxed && row.def.maxLevel > 1 ? `Lv ${String(row.level)} · Max` : `Lv ${String(row.level)}`,
  );
}

function buildTitle(row: UpgradeRow): HTMLElement {
  const title = el("div", "upg-title");
  title.append(el("h3", "upg-name", row.name));
  const level = buildLevel(row);
  if (level) title.append(level);
  if (row.def.changesPlay && !row.maxed) {
    const tag = el("span", "upg-tag");
    tag.append(icon("star"), "Changes play");
    title.append(tag);
  }
  return title;
}

function buildPriceContent(row: UpgradeRow, price: HTMLButtonElement, eta: HTMLElement): void {
  if (row.status === "locked") {
    price.classList.add("locked");
    price.append(icon("lock"), el("small", "", "Locked"));
    return;
  }
  if (row.status === "maxed") {
    price.append("Max");
    return;
  }
  const amount = el("span", "price-amt");
  if (row.def.currency === "lessons") amount.append(icon("book"));
  amount.append(formatPrice(row.cost, row.def.currency));
  price.append(amount);
  if (row.status === "no") price.append(eta);
}

function buildPrice(row: UpgradeRow): { price: HTMLButtonElement; eta: HTMLElement } {
  const price = button("price-btn");
  price.dataset["upgradeId"] = row.def.id;
  const eta = el("small", "price-eta");
  buildPriceContent(row, price, eta);
  if (row.status !== "yes") price.setAttribute("aria-disabled", "true");
  return { price, eta };
}

/** Builds a fresh `li.upg` for a row (called only when the row key changes). */
export function createUpgradeRowView(row: UpgradeRow): UpgradeRowView {
  const element = el("li", "upg");
  element.dataset["afford"] = row.status === "maxed" ? "no" : row.status;
  if (row.maxed) element.dataset["maxed"] = "true";
  const text = el("div");
  text.append(buildTitle(row));
  if (row.effectText) text.append(el("p", "upg-effect", row.effectText));
  if (row.flavor) text.append(el("p", "upg-flavor", row.flavor));
  const { price, eta } = buildPrice(row);
  element.append(text, price);
  const view = { key: upgradeRowKey(row), element, price, eta };
  updateUpgradeRowView(view, row);
  return view;
}

/** Guarded per-frame writes: saving-up progress hairline, ETA caption and the accessible name. */
export function updateUpgradeRowView(view: UpgradeRowView, row: UpgradeRow): void {
  writeAttr(view.price, "aria-label", priceButtonLabel(row));
  if (row.status !== "no") return;
  writeStyle(view.price, "--p", row.progress.toFixed(3));
  const eta = formatEta(row.etaSec);
  writeText(view.eta, eta);
  writeHidden(view.eta, eta === "");
}
