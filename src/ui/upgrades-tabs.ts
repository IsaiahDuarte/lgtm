/**
 * Currency tab strip for the Upgrades panel: `$ Tools`, `XP Skills`, `L Practices`, each with its
 * category glyph (`UPGRADE_CATEGORY_ICONS`) and its balance in its unit (`$40`, `30 XP`, `2 Lessons`)
 * beside the affordable count; the active tab gets a clean rounded border in its currency colour.
 * A tab appears once its currency is earned; with only Tools revealed the strip hides entirely.
 */
import type { UpgradeCategory } from "../core/domain-types";
import type { GameState } from "../core/state";
import { button, el, icon, srOnly, writeAttr, writeHidden, writeText } from "./dom";
import { formatBadge } from "./format";
import { isCategoryRevealed } from "./disclosure";
import { affordableCount, currencyBalance, UPGRADE_CATEGORIES } from "./upgrade-model";
import { UPGRADE_CATEGORY_ICONS } from "./upgrade-icons";
import { CURRENCY_GLYPHS, formatPrice } from "./upgrades-format";
import type { UpgradeCurrency } from "../core/content/schemas";

interface TabSpec {
  readonly label: string;
  readonly cur: string;
  readonly currency: UpgradeCurrency;
}

const TAB_SPECS: Readonly<Record<UpgradeCategory, TabSpec>> = {
  tools: { label: "Tools", cur: "usd", currency: "dollars" },
  skills: { label: "Skills", cur: "xp", currency: "xp" },
  practices: { label: "Practices", cur: "lessons", currency: "lessons" },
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

function buildTop(category: UpgradeCategory, spec: TabSpec): HTMLElement {
  const top = el("span", "top");
  top.append(
    icon(UPGRADE_CATEGORY_ICONS[category], "tab-icon"),
    el("span", "g", CURRENCY_GLYPHS[spec.currency]),
    spec.label,
  );
  return top;
}

function buildTab(category: UpgradeCategory): TabNodes {
  const spec = TAB_SPECS[category];
  const tab = button("cur-tab");
  tab.id = `upg-tab-${category}`;
  tab.setAttribute("role", "tab");
  tab.setAttribute("aria-controls", "upg-tabpanel");
  tab.dataset["cur"] = spec.cur;
  tab.dataset["category"] = category;
  const amount = el("span", "amt-num");
  const badge = el("span", "badge");
  badge.setAttribute("aria-hidden", "true");
  const amt = el("span", "amt");
  amt.append(amount, badge);
  const sr = srOnly();
  tab.append(buildTop(category, spec), amt, sr);
  return { tab, amount, badge, sr };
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
  element.setAttribute("aria-label", "Upgrade type");
  const nodes = new Map(UPGRADE_CATEGORIES.map((category) => [category, buildTab(category)]));
  for (const tabNodes of nodes.values()) element.append(tabNodes.tab);
  let revealed: readonly UpgradeCategory[] = UPGRADE_CATEGORIES;
  const onClick = (event: MouseEvent): void => {
    const category = categoryOf(event.target);
    if (category) onSelect(category);
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    const current = categoryOf(event.target);
    if (!current) return;
    const next = nextRovedCategory(revealed, current, event.key);
    if (next === null) return;
    event.preventDefault();
    onSelect(next);
    nodes.get(next)?.tab.focus();
  };
  element.addEventListener("click", onClick);
  element.addEventListener("keydown", onKeyDown);

  return {
    element,
    update(state, selected) {
      revealed = UPGRADE_CATEGORIES.filter((category) => isCategoryRevealed(state, category));
      writeHidden(element, revealed.length < 2);
      for (const [category, tabNodes] of nodes) updateTab(state, category, tabNodes, selected);
    },
    destroy() {
      element.removeEventListener("click", onClick);
      element.removeEventListener("keydown", onKeyDown);
      element.remove();
    },
  };
}

function nextRovedCategory(
  revealed: readonly UpgradeCategory[],
  current: UpgradeCategory,
  key: string,
): UpgradeCategory | null {
  const count = revealed.length;
  if (count === 0) return null;
  if (key === "Home") return revealed[0] ?? null;
  if (key === "End") return revealed[count - 1] ?? null;
  const step = rovingStep(key);
  if (step === 0) return null;
  const index = (revealed.indexOf(current) + step + count) % count;
  return revealed[index] ?? current;
}

function rovingStep(key: string): number {
  if (key === "ArrowRight" || key === "ArrowDown") return 1;
  if (key === "ArrowLeft" || key === "ArrowUp") return -1;
  return 0;
}

function updateTab(
  state: GameState,
  category: UpgradeCategory,
  tabNodes: TabNodes,
  selected: UpgradeCategory,
): void {
  const isSelected = category === selected;
  writeHidden(tabNodes.tab, !isCategoryRevealed(state, category));
  writeAttr(tabNodes.tab, "aria-selected", isSelected ? "true" : "false");
  writeAttr(tabNodes.tab, "tabindex", isSelected ? "0" : "-1");
  const { currency } = TAB_SPECS[category];
  writeText(tabNodes.amount, formatPrice(currencyBalance(state, currency), currency));
  const count = affordableCount(state, category);
  const badge = formatBadge(count);
  writeText(tabNodes.badge, badge);
  writeHidden(tabNodes.badge, badge === "");
  writeText(tabNodes.sr, badge === "" ? "" : `, ${badge} affordable`);
}
