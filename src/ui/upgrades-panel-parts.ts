/** Small DOM builders for the Upgrades panel: group headers and the full-width gold Buy all key. */
import type { UpgradeRowStatus } from "./upgrade-model";
import { button, el } from "./dom";

/** Group heading words by row status. */
export const GROUP_LABELS: Readonly<Record<UpgradeRowStatus, string>> = {
  yes: "Affordable",
  no: "Saving up",
  locked: "Locked",
  maxed: "Owned",
};

/** One `li.upg-group` heading (label + count). */
export interface GroupHeader {
  readonly element: HTMLLIElement;
  readonly label: HTMLSpanElement;
  readonly count: HTMLElement;
}

/** Builds a group heading. */
export function buildGroupHeader(status: UpgradeRowStatus, extraClass = ""): GroupHeader {
  const element = el("li", extraClass ? `upg-group ${extraClass}` : "upg-group");
  const label = el("span", "upg-group-lbl", GROUP_LABELS[status]);
  const count = el("span", "n");
  element.append(label, count);
  return { element, label, count };
}

/** Buy all key nodes: `Buy all (+N)` text and the total. */
export interface BuyAllNodes {
  readonly button: HTMLButtonElement;
  readonly text: HTMLElement;
  readonly total: HTMLElement;
}

/** Builds the always-visible full-width Buy max key (`.tactile-gold` when affordable, disabled otherwise). */
export function buildBuyAll(): BuyAllNodes {
  const node = button("tactile-btn buy-all");
  node.disabled = true;
  const text = el("span", "buy-all-lbl", "Buy max");
  const total = el("span", "num");
  total.hidden = true;
  node.append(text, total);
  return { button: node, text, total };
}
