/**
 * DOM builders for one big, full-row tappable upgrade card (`li.upg > button.upg-card`, Rico's Haul
 * style) and its guarded per-frame updates. Text block: bold name + level badge (+ `New mechanic`
 * chip), then ONE plain effect line (or a lock line). Right: a `Buy` / `Need` / `Locked` / `Owned`
 * pill with the price, a saving-up fill and an ETA. Tapping is wired by the panel (hold repeats).
 */
import { button, el, icon, writeAttr, writeHidden, writeStyle, writeText } from "./dom";
import type { UpgradeRow } from "./upgrade-model";
import {
  formatEta,
  formatPrice,
  levelBadge,
  pillLabel,
  plainLockReason,
  upgradeCardLabel,
} from "./upgrades-format";

/** Live card nodes plus the build key they were created for. */
export interface UpgradeRowView {
  readonly key: string;
  readonly element: HTMLLIElement;
  readonly card: HTMLButtonElement;
  readonly eta: HTMLElement;
}

/** Key that forces a fresh card node when it changes (buy state, level or price). */
export function upgradeRowKey(row: UpgradeRow): string {
  return `${row.def.id}:${row.status}:${String(row.level)}:${String(row.cost)}`;
}

function buildTitle(row: UpgradeRow): HTMLSpanElement {
  const title = el("span", "upg-title");
  title.append(el("span", "upg-name", row.name));
  const badge = levelBadge(row);
  if (badge) title.append(el("span", row.maxed ? "upg-lv is-max" : "upg-lv", badge));
  if (row.def.changesPlay && !row.maxed) {
    const tag = el("span", "upg-tag");
    tag.append(icon("star"), "New mechanic");
    title.append(tag);
  }
  return title;
}

function buildEffect(row: UpgradeRow): HTMLSpanElement | null {
  if (row.locked) {
    const lock = el("span", "upg-effect is-locked");
    lock.append(icon("lock"), plainLockReason(row.lockReason));
    return lock;
  }
  return row.effectText ? el("span", "upg-effect", row.effectText) : null;
}

function buildPill(row: UpgradeRow, eta: HTMLElement): HTMLSpanElement {
  const pill = el("span", "upg-pill");
  pill.setAttribute("aria-hidden", "true");
  pill.append(el("span", "upg-pill-lbl", pillLabel(row)));
  if (row.status === "maxed") {
    pill.append(icon("check"));
    return pill;
  }
  if (row.status === "locked") {
    pill.append(icon("lock"));
    return pill;
  }
  pill.append(el("span", "upg-pill-price num", formatPrice(row.cost, row.def.currency)));
  if (row.status === "no") pill.append(eta);
  return pill;
}

/** Builds a fresh `li.upg` card for a row (called only when the row key changes). */
export function createUpgradeRowView(row: UpgradeRow): UpgradeRowView {
  const element = el("li", "upg");
  element.dataset["afford"] = row.status === "maxed" ? "no" : row.status;
  if (row.maxed) element.dataset["maxed"] = "true";
  const card = button("upg-card");
  card.dataset["upgradeId"] = row.def.id;
  if (row.status !== "yes") card.setAttribute("aria-disabled", "true");
  const text = el("span", "upg-text");
  text.append(buildTitle(row));
  const effect = buildEffect(row);
  if (effect) text.append(effect);
  const eta = el("small", "upg-eta num");
  card.append(text, buildPill(row, eta));
  element.append(card);
  const view = { key: upgradeRowKey(row), element, card, eta };
  updateUpgradeRowView(view, row);
  return view;
}

/** Guarded per-frame writes: saving-up fill, ETA caption and the accessible name. */
export function updateUpgradeRowView(view: UpgradeRowView, row: UpgradeRow): void {
  writeAttr(view.card, "aria-label", upgradeCardLabel(row));
  if (row.status !== "no") return;
  writeStyle(view.card, "--p", row.progress.toFixed(3));
  const eta = formatEta(row.etaSec);
  writeText(view.eta, eta);
  writeHidden(view.eta, eta === "");
}
