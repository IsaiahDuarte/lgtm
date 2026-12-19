/**
 * Upgrades panel body (`div.panel-body`): full-width currency tabs on row 1, category explainer +
 * Buy max on row 2, sticky group headers (Affordable · Saving up · Locked · Owned), Owned
 * collapsed by default, and a gold `NEXT` marker on Quick-Buy's target row.
 */
import type { UpgradeCategory } from "../core/domain-types";
import type { GameState } from "../core/state";
import { clampSelectedCategory } from "./disclosure";
import { el, writeAttr, writeClass, writeHidden, writeText } from "./dom";
import { bindHoldToRepeat, type HoldStep } from "./hold-repeat";
import { buildQuickBuy } from "./quick-buy-model";
import { createRiskToggles, type RiskTogglesView } from "./risk-toggles";
import {
  buildUpgradeRows,
  buyAllPlan,
  type UpgradeRow,
  type UpgradeRowStatus,
} from "./upgrade-model";
import { buyAllLabel, buyAllText, CATEGORY_EXPLAINERS, formatPrice } from "./upgrades-format";
import {
  buildBuyAll,
  buildGroupHeader,
  buildGroupToggle,
  GROUP_LABELS,
  syncGroupToggle,
  type BuyAllNodes,
  type GroupHeader,
} from "./upgrades-panel-parts";
import {
  createUpgradeRowView,
  updateUpgradeRowView,
  upgradeRowKey,
  type UpgradeRowView,
} from "./upgrades-row";
import { createCurrencyTabs, type CurrencyTabsView } from "./upgrades-tabs";
import type { Dispatch, UiContext, UiView } from "./view";

export interface UpgradesPanelView extends UiView {
  selectCategory(category: UpgradeCategory): void;
}

const EXTRA_GROUPS = ["locked", "maxed"] as const satisfies readonly UpgradeRowStatus[];
const CATEGORY_LABELS: Readonly<Record<UpgradeCategory, string>> = {
  tools: "Tools",
  skills: "Skills",
  practices: "Practices",
};

interface PanelDom {
  readonly element: HTMLDivElement;
  readonly tabs: CurrencyTabsView;
  readonly explainer: HTMLParagraphElement;
  readonly tabpanel: HTMLDivElement;
  readonly list: HTMLUListElement;
  readonly topHeader: GroupHeader;
  readonly headers: ReadonlyMap<UpgradeRowStatus, GroupHeader>;
  readonly buyAll: BuyAllNodes;
  readonly lockedToggle: HTMLButtonElement;
  readonly ownedToggle: HTMLButtonElement;
  readonly risk: RiskTogglesView;
}

interface PanelModel {
  selected: UpgradeCategory;
  lastState: GameState | null;
  signature: string;
  rowsById: ReadonlyMap<string, UpgradeRow>;
  showLocked: boolean;
  showOwned: boolean;
  readonly pool: Map<string, UpgradeRowView>;
}

function buildPanelDom(
  onSelect: (category: UpgradeCategory) => void,
  dispatch: Dispatch,
): PanelDom {
  const element = el("div", "panel-body upg-panel");
  const tabs = createCurrencyTabs(onSelect);
  const buyAll = buildBuyAll();
  const explainer = el("p", "upg-explainer");
  const subbar = el("div", "upg-subbar");
  subbar.append(explainer, buyAll.button);
  const head = el("div", "upg-head");
  head.append(tabs.element, subbar);

  const tabpanel = el("div", "upg-tabpanel");
  tabpanel.id = "upg-tabpanel";
  tabpanel.setAttribute("role", "tabpanel");
  const list = el("ul", "upg-list");
  const topHeader = buildGroupHeader("yes", "upg-group-top");
  const headers = new Map(EXTRA_GROUPS.map((status) => [status, buildGroupHeader(status)]));
  const lockedToggle = buildGroupToggle("locked-toggle");
  const ownedToggle = buildGroupToggle("owned-toggle");
  headers.get("locked")?.element.append(lockedToggle);
  headers.get("maxed")?.element.append(ownedToggle);
  const risk = createRiskToggles(dispatch);
  tabpanel.append(risk.element, list);
  element.append(head, tabpanel);
  return {
    element,
    tabs,
    explainer,
    tabpanel,
    list,
    topHeader,
    headers,
    buyAll,
    lockedToggle,
    ownedToggle,
    risk,
  };
}

function groupRows(rows: readonly UpgradeRow[]): Map<UpgradeRowStatus, UpgradeRow[]> {
  const groups = new Map<UpgradeRowStatus, UpgradeRow[]>();
  for (const row of rows) {
    const list = groups.get(row.status) ?? [];
    list.push(row);
    groups.set(row.status, list);
  }
  return groups;
}

function pooledRow(pool: Map<string, UpgradeRowView>, row: UpgradeRow): UpgradeRowView {
  const existing = pool.get(row.def.id);
  if (existing?.key === upgradeRowKey(row)) return existing;
  const created = createUpgradeRowView(row);
  pool.set(row.def.id, created);
  return created;
}

function captureListFocus(dom: PanelDom): string | null {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !dom.list.contains(active)) return null;
  if (active === dom.lockedToggle) return ":locked";
  if (active === dom.ownedToggle) return ":owned";
  return active.dataset["upgradeId"] ?? null;
}

function restoreListFocus(dom: PanelDom, model: PanelModel, target: string | null): void {
  if (target === null) return;
  if (target === ":locked") {
    if (dom.lockedToggle.isConnected) dom.lockedToggle.focus();
  } else if (target === ":owned") {
    if (dom.ownedToggle.isConnected) dom.ownedToggle.focus();
  } else {
    model.pool.get(target)?.card.focus();
  }
}

function rebuildList(dom: PanelDom, model: PanelModel, rows: readonly UpgradeRow[]): void {
  const groups = groupRows(rows);
  const children: HTMLLIElement[] = [];
  const activeRows = [...(groups.get("yes") ?? []), ...(groups.get("no") ?? [])];
  if (activeRows.length > 0) {
    children.push(
      dom.topHeader.element,
      ...activeRows.map((row) => pooledRow(model.pool, row).element),
    );
  }
  for (const status of EXTRA_GROUPS) {
    const groupList = groups.get(status) ?? [];
    const header = dom.headers.get(status);
    if (groupList.length === 0 || !header) continue;
    const expanded = status === "locked" ? model.showLocked : model.showOwned;
    const visible = expanded ? groupList : [];
    children.push(header.element, ...visible.map((row) => pooledRow(model.pool, row).element));
  }
  for (const id of [...model.pool.keys()]) {
    if (!model.rowsById.has(id)) model.pool.delete(id);
  }
  dom.list.replaceChildren(...children);
}

function updateHeaders(
  dom: PanelDom,
  model: PanelModel,
  state: GameState,
  rows: readonly UpgradeRow[],
): void {
  const groups = groupRows(rows);
  const affordCount = groups.get("yes")?.length ?? 0;
  const savingCount = groups.get("no")?.length ?? 0;
  writeText(dom.topHeader.label, affordCount > 0 ? GROUP_LABELS.yes : "All caught up · Saving up");
  writeText(dom.topHeader.count, String(affordCount > 0 ? affordCount : savingCount));
  for (const [status, header] of dom.headers) {
    writeText(header.count, String(groups.get(status)?.length ?? 0));
  }
  const plan = buyAllPlan(state, model.selected);
  const currency = rows[0]?.def.currency ?? "dollars";
  const canBuyMax = plan.count >= 2;
  writeHidden(dom.buyAll.button, !canBuyMax);
  writeText(dom.buyAll.text, buyAllText(plan.count));
  writeText(dom.buyAll.total, canBuyMax ? formatPrice(plan.total, currency) : "");
  writeHidden(dom.buyAll.total, !canBuyMax);
  writeAttr(dom.buyAll.button, "aria-label", buyAllLabel(plan.count, plan.total, currency));
  dom.buyAll.button.disabled = !canBuyMax;
  writeClass(dom.buyAll.button, "tactile-gold", canBuyMax);
  syncGroupToggle(dom.lockedToggle, model.showLocked, "locked");
  syncGroupToggle(dom.ownedToggle, model.showOwned, "owned");
}

function renderPanel(dom: PanelDom, model: PanelModel, state: GameState): void {
  model.selected = clampSelectedCategory(state, model.selected);
  const rows = buildUpgradeRows(state, model.selected);
  model.rowsById = new Map(rows.map((row) => [row.def.id, row]));
  dom.tabs.update(state, model.selected);
  dom.risk.update(state, model.selected === "tools");
  const explainerText = CATEGORY_EXPLAINERS[model.selected];
  writeText(dom.explainer, explainerText);
  writeAttr(dom.explainer, "title", explainerText);
  writeAttr(dom.tabpanel, "aria-labelledby", `upg-tab-${model.selected}`);
  writeAttr(dom.list, "aria-label", `${CATEGORY_LABELS[model.selected]} upgrades`);
  const focusTarget = captureListFocus(dom);
  const sig = `${model.selected}|${String(model.showLocked)}|${String(model.showOwned)}|${rows.map(upgradeRowKey).join("|")}`;
  const rebuilt = sig !== model.signature;
  if (rebuilt) rebuildList(dom, model, rows);
  model.signature = sig;
  const nextId = buildQuickBuy(state).target?.upgradeId ?? null;
  for (const row of rows) {
    const rowView = model.pool.get(row.def.id);
    if (rowView) updateUpgradeRowView(rowView, row, row.def.id === nextId);
  }
  updateHeaders(dom, model, state, rows);
  if (rebuilt) restoreListFocus(dom, model, focusTarget);
}

function cardStep(dispatch: Dispatch, model: PanelModel, target: Element): HoldStep | null {
  const id = target.closest<HTMLElement>(".upg-card")?.dataset["upgradeId"];
  if (id === undefined) return null;
  return () => {
    const row = model.rowsById.get(id);
    if (!row?.affordable) return false;
    dispatch({ type: "BuyUpgrade", category: row.def.category, upgradeId: row.def.id });
    return true;
  };
}

function handleClick(
  dispatch: Dispatch,
  dom: PanelDom,
  model: PanelModel,
  event: MouseEvent,
): void {
  if (!(event.target instanceof Element)) return;
  const target = event.target.closest("button");
  if (!target) return;
  if (target === dom.lockedToggle) {
    model.showLocked = !model.showLocked;
    if (model.lastState) renderPanel(dom, model, model.lastState);
  } else if (target === dom.ownedToggle) {
    model.showOwned = !model.showOwned;
    if (model.lastState) renderPanel(dom, model, model.lastState);
  } else if (target === dom.buyAll.button) {
    dispatch({ type: "BuyAllAffordable", category: model.selected });
  }
}

/** Creates the Upgrades panel body. */
export function createUpgradesPanel(ctx: UiContext): UpgradesPanelView {
  const model: PanelModel = {
    selected: "tools",
    lastState: null,
    signature: "",
    rowsById: new Map(),
    showLocked: false,
    showOwned: false,
    pool: new Map(),
  };
  const selectCategory = (category: UpgradeCategory): void => {
    model.selected = category;
    if (model.lastState) renderPanel(dom, model, model.lastState);
  };
  const dom = buildPanelDom(selectCategory, ctx.dispatch);
  const onClick = (event: MouseEvent): void => {
    handleClick(ctx.dispatch, dom, model, event);
  };
  dom.element.addEventListener("click", onClick);
  const unbindHold = bindHoldToRepeat(dom.list, (target) => cardStep(ctx.dispatch, model, target));
  return {
    element: dom.element,
    update(state) {
      model.lastState = state;
      renderPanel(dom, model, state);
    },
    selectCategory,
    destroy() {
      dom.element.removeEventListener("click", onClick);
      unbindHold();
      dom.tabs.destroy();
      model.pool.clear();
      dom.element.remove();
    },
  };
}
