/** Currency tab strip for the Upgrades panel: `$ Tools`, `XP Skills`, `Lessons Practices`, locked `Perks`. */
import type { UpgradeCategory } from "../core/domain-types";
import type { GameState } from "../core/state";
import { button, el, icon, srOnly, writeAttr, writeHidden, writeText } from "./dom";
import { formatBadge, formatNumber } from "./format";
import { affordableCount, currencyBalance, UPGRADE_CATEGORIES } from "./upgrade-model";
import type { UpgradeCurrency } from "../core/content/schemas";

interface TabSpec {
  readonly label: string;
  readonly cur: string;
  readonly glyph: string;
  readonly iconId: string;
  readonly currency: UpgradeCurrency;
}

const TAB_SPECS: Readonly<Record<UpgradeCategory, TabSpec>> = {
  tools: { label: "Tools", cur: "usd", glyph: "$", iconId: "", currency: "dollars" },
  skills: { label: "Skills", cur: "xp", glyph: "XP", iconId: "", currency: "xp" },
  practices: { label: "Practices", cur: "lessons", glyph: "", iconId: "book", currency: "lessons" },
};

interface TabNodes {
  readonly tab: HTMLButtonElement;
  readonly amount: HTMLElement;
  readonly badge: HTMLElement;
  readonly sr: HTMLElement;
}

/** Currency tabs view: arrow keys rove between the three live tabs. */
export interface CurrencyTabsView {
  readonly element: HTMLElement;
  update(state: GameState, selected: UpgradeCategory): void;
  destroy(): void;
}

function buildTop(glyph: string, iconId: string, label: string): HTMLElement {
  const top = el("span", "top");
  const g = el("span", "g", glyph);
  if (iconId) g.append(icon(iconId));
  top.append(g, label);
  return top;
}

function buildTab(category: UpgradeCategory): TabNodes {
  const spec = TAB_SPECS[category];
  const tab = button("cur-tab");
  tab.setAttribute("role", "tab");
  tab.dataset["cur"] = spec.cur;
  tab.dataset["category"] = category;
  const amount = el("span", "amt-num");
  const badge = el("span", "badge");
  badge.setAttribute("aria-hidden", "true");
  const amt = el("span", "amt");
  amt.append(amount, badge);
  const sr = srOnly();
  tab.append(buildTop(spec.glyph, spec.iconId, spec.label), amt, sr);
  return { tab, amount, badge, sr };
}

function buildPerksTab(): HTMLButtonElement {
  const tab = button("cur-tab");
  tab.setAttribute("role", "tab");
  tab.setAttribute("aria-selected", "false");
  tab.setAttribute("aria-disabled", "true");
  tab.tabIndex = -1;
  tab.dataset["cur"] = "resume";
  tab.append(buildTop("", "lock", "Perks"), el("span", "amt", "V1.1"), srOnly(", coming in V1.1"));
  return tab;
}

function categoryOf(target: EventTarget | null): UpgradeCategory | undefined {
  if (!(target instanceof Element)) return undefined;
  const id = target.closest<HTMLElement>(".cur-tab")?.dataset["category"];
  return UPGRADE_CATEGORIES.find((category) => category === id);
}

/** Creates the tab strip; `onSelect` fires on click or arrow-key roving. */
export function createCurrencyTabs(
  onSelect: (category: UpgradeCategory) => void,
): CurrencyTabsView {
  const element = el("div", "cur-tabs");
  element.setAttribute("role", "tablist");
  element.setAttribute("aria-label", "Currency");
  const nodes = new Map(UPGRADE_CATEGORIES.map((category) => [category, buildTab(category)]));
  for (const tabNodes of nodes.values()) element.append(tabNodes.tab);
  element.append(buildPerksTab());
  const onClick = (event: MouseEvent): void => {
    const category = categoryOf(event.target);
    if (category) onSelect(category);
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    const current = categoryOf(event.target);
    const step = rovingStep(event.key);
    if (!current || step === 0) return;
    event.preventDefault();
    const next = roveCategory(current, step);
    onSelect(next);
    nodes.get(next)?.tab.focus();
  };
  element.addEventListener("click", onClick);
  element.addEventListener("keydown", onKeyDown);

  return {
    element,
    update(state, selected) {
      for (const [category, tabNodes] of nodes) updateTab(state, category, tabNodes, selected);
    },
    destroy() {
      element.removeEventListener("click", onClick);
      element.removeEventListener("keydown", onKeyDown);
      element.remove();
    },
  };
}

function rovingStep(key: string): number {
  if (key === "ArrowRight" || key === "ArrowDown") return 1;
  if (key === "ArrowLeft" || key === "ArrowUp") return -1;
  return 0;
}

function roveCategory(current: UpgradeCategory, step: number): UpgradeCategory {
  const count = UPGRADE_CATEGORIES.length;
  const index = (UPGRADE_CATEGORIES.indexOf(current) + step + count) % count;
  return UPGRADE_CATEGORIES[index] ?? current;
}

function updateTab(
  state: GameState,
  category: UpgradeCategory,
  tabNodes: TabNodes,
  selected: UpgradeCategory,
): void {
  const isSelected = category === selected;
  writeAttr(tabNodes.tab, "aria-selected", isSelected ? "true" : "false");
  writeAttr(tabNodes.tab, "tabindex", isSelected ? "0" : "-1");
  writeText(tabNodes.amount, formatNumber(currencyBalance(state, TAB_SPECS[category].currency)));
  const count = affordableCount(state, category);
  const badge = formatBadge(count);
  writeText(tabNodes.badge, badge);
  writeHidden(tabNodes.badge, badge === "");
  writeText(tabNodes.sr, badge === "" ? "" : `, ${badge} affordable`);
}
