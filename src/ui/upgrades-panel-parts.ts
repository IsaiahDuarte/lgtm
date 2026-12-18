/** Small DOM builders for the Upgrades panel: sticky group headers, toggles, and Buy max key. */
import type { UpgradeRowStatus } from "./upgrade-model";
import { button, el, writeAttr, writeText } from "./dom";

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

/** Builds a sticky group heading. */
export function buildGroupHeader(status: UpgradeRowStatus, extraClass = ""): GroupHeader {
  const element = el("li", extraClass ? `upg-group ${extraClass}` : "upg-group");
  const label = el("span", "upg-group-lbl", GROUP_LABELS[status]);
  const count = el("span", "n");
  element.append(label, count);
  return { element, label, count };
}

/** Builds a Show/Hide toggle button for a collapsible group (Locked or Owned). */
export function buildGroupToggle(className: string): HTMLButtonElement {
  const btn = button(`btn btn-ghost ${className}`, "Show");
  btn.setAttribute("aria-expanded", "false");
  return btn;
}

/** Syncs a collapsible group toggle's visible text and ARIA state. */
export function syncGroupToggle(btn: HTMLButtonElement, expanded: boolean, noun: string): void {
  writeText(btn, expanded ? "Hide" : "Show");
  writeAttr(btn, "aria-expanded", String(expanded));
  writeAttr(btn, "aria-label", `${expanded ? "Hide" : "Show"} ${noun} upgrades`);
}

/** Buy all key nodes: `Buy max` text and the total. */
export interface BuyAllNodes {
  readonly button: HTMLButtonElement;
  readonly text: HTMLElement;
  readonly total: HTMLElement;
}

/** Builds the Buy max key (`.tactile-gold` when affordable, disabled otherwise). */
export function buildBuyAll(): BuyAllNodes {
  const node = button("tactile-btn tactile-sm buy-all");
  node.disabled = true;
  const text = el("span", "buy-all-lbl", "Buy max");
  const total = el("span", "num");
  total.hidden = true;
  node.append(text, total);
  return { button: node, text, total };
}
