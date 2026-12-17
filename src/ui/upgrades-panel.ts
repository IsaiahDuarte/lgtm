/**
 * Upgrades panel body (`div.panel-body`): big currency tabs, a 1-line plain-English explainer of the
 * selected currency, and roomy Rico's Haul–style cards grouped Affordable (with `Buy all`) → Saving up
 * → Locked → Owned. Tap a card to buy, hold to keep buying. The list DOM is rebuilt only when the
 * keyed row signature changes; every other frame performs guarded writes only.
 */
import type { UpgradeCategory } from "../core/domain-types";
import type { GameState } from "../core/state";
import { clampSelectedCategory } from "./disclosure";
import { button, el, writeAttr, writeHidden, writeText } from "./dom";
import { bindHoldToRepeat } from "./hold-repeat";
import type { HoldStep } from "./hold-repeat";
import type { UpgradeRow, UpgradeRowStatus } from "./upgrade-model";
import { buildUpgradeRows, buyAllPlan } from "./upgrade-model";
import { buyAllLabel, CATEGORY_EXPLAINERS, formatPrice } from "./upgrades-format";
import { createUpgradeRowView, updateUpgradeRowView, upgradeRowKey } from "./upgrades-row";
import type { UpgradeRowView } from "./upgrades-row";
import { createRiskToggles } from "./risk-toggles";
import type { RiskTogglesView } from "./risk-toggles";
import { createCurrencyTabs } from "./upgrades-tabs";
import type { CurrencyTabsView } from "./upgrades-tabs";
import type { Dispatch, UiContext, UiView } from "./view";

/** Upgrades panel view; the composition root wraps `element` in `aside.panel` + `.pane-head`. */
export interface UpgradesPanelView extends UiView {
  selectCategory(category: UpgradeCategory): void;
}

const EXTRA_GROUPS = ["locked", "maxed"] as const satisfies readonly UpgradeRowStatus[];
const GROUP_LABELS: Readonly<Record<UpgradeRowStatus, string>> = {
  yes: "Affordable",
  no: "Saving up",
  locked: "Locked",
  maxed: "Owned",
};
/** `Buy all` appears from two affordable buys up (one is just a tap on its card). */
const BUY_ALL_MIN_COUNT = 2;
const CATEGORY_LABELS: Readonly<Record<UpgradeCategory, string>> = {
  tools: "Tools",
  skills: "Skills",
  practices: "Practices",
};

interface GroupHeader {
  readonly element: HTMLLIElement;
  readonly label: HTMLSpanElement;
  readonly count: HTMLElement;
}

interface PanelDom {
  readonly element: HTMLDivElement;
  readonly tabs: CurrencyTabsView;
  readonly explainer: HTMLParagraphElement;
  readonly tabpanel: HTMLDivElement;
  readonly list: HTMLUListElement;
  readonly topHeader: GroupHeader;
  readonly headers: ReadonlyMap<UpgradeRowStatus, GroupHeader>;
  readonly buyAll: HTMLButtonElement;
  readonly buyAllTotal: HTMLElement;
  readonly lockedToggle: HTMLButtonElement;
  readonly risk: RiskTogglesView;
}

interface PanelModel {
  selected: UpgradeCategory;
  lastState: GameState | null;
  signature: string;
  rowsById: ReadonlyMap<string, UpgradeRow>;
  showLocked: boolean;
  readonly pool: Map<string, UpgradeRowView>;
}

function buildGroupHeader(status: UpgradeRowStatus, extraClass = ""): GroupHeader {
  const element = el("li", extraClass ? `upg-group ${extraClass}` : "upg-group");
  const label = el("span", "upg-group-lbl", GROUP_LABELS[status]);
  const count = el("span", "n");
  element.append(label, count);
  return { element, label, count };
}

function buildPanelDom(
  onSelect: (category: UpgradeCategory) => void,
  dispatch: Dispatch,
): PanelDom {
  const element = el("div", "panel-body upg-panel");
  const tabs = createCurrencyTabs(onSelect);
  const explainer = el("p", "upg-explainer");
  const tabpanel = el("div", "upg-tabpanel");
  tabpanel.id = "upg-tabpanel";
  tabpanel.setAttribute("role", "tabpanel");
  tabpanel.setAttribute("aria-labelledby", "upg-tab-tools");
  const list = el("ul", "upg-list");
  const topHeader = buildGroupHeader("yes", "upg-group-top");
  const headers = new Map(EXTRA_GROUPS.map((status) => [status, buildGroupHeader(status)]));
  const buyAll = button("btn buy-all", "Buy all");
  const buyAllTotal = el("span", "num");
  buyAll.append(buyAllTotal);
  topHeader.element.append(buyAll);
  const lockedToggle = button("btn btn-ghost locked-toggle", "Show");
  headers.get("locked")?.element.append(lockedToggle);
  const risk = createRiskToggles(dispatch);
  const head = el("div", "upg-head");
  head.append(tabs.element, explainer);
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
    buyAllTotal,
    lockedToggle,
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
  if (active === dom.buyAll) return ":buyAll";
  return active.dataset["upgradeId"] ?? null;
}

function restoreListFocus(dom: PanelDom, model: PanelModel, target: string | null): void {
  if (target === null) return;
  if (target === ":locked") {
    if (dom.lockedToggle.isConnected) dom.lockedToggle.focus();
  } else if (target === ":buyAll") {
    const dest = !dom.buyAll.hidden && dom.buyAll.isConnected ? dom.buyAll : null;
    (dest ?? dom.list.querySelector<HTMLButtonElement>(".upg-card"))?.focus();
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
    const visible = status === "locked" && !model.showLocked ? [] : groupList;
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
  writeText(dom.buyAllTotal, formatPrice(plan.total, currency));
  writeAttr(dom.buyAll, "aria-label", buyAllLabel(plan.count, plan.total, currency));
  writeHidden(dom.buyAll, plan.count < BUY_ALL_MIN_COUNT);
  writeText(dom.lockedToggle, model.showLocked ? "Hide" : "Show");
  writeAttr(dom.lockedToggle, "aria-expanded", String(model.showLocked));
  writeAttr(
    dom.lockedToggle,
    "aria-label",
    model.showLocked ? "Hide locked upgrades" : "Show locked upgrades",
  );
}

function renderPanel(dom: PanelDom, model: PanelModel, state: GameState): void {
  model.selected = clampSelectedCategory(state, model.selected);
  const rows = buildUpgradeRows(state, model.selected);
  model.rowsById = new Map(rows.map((row) => [row.def.id, row]));
  dom.tabs.update(state, model.selected);
  dom.risk.update(state, model.selected === "tools");
  writeText(dom.explainer, CATEGORY_EXPLAINERS[model.selected]);
  writeAttr(dom.tabpanel, "aria-labelledby", `upg-tab-${model.selected}`);
  writeAttr(dom.list, "aria-label", `${CATEGORY_LABELS[model.selected]} upgrades`);
  const focusTarget = captureListFocus(dom);
  const signature = `${model.selected}|${String(model.showLocked)}|${rows.map(upgradeRowKey).join("|")}`;
  const rebuilt = signature !== model.signature;
  if (rebuilt) rebuildList(dom, model, rows);
  model.signature = signature;
  for (const row of rows) {
    const rowView = model.pool.get(row.def.id);
    if (rowView) updateUpgradeRowView(rowView, row);
  }
  updateHeaders(dom, model, state, rows);
  if (rebuilt || focusTarget === ":buyAll") restoreListFocus(dom, model, focusTarget);
}

/** Tap / hold step for the card under `target` (by upgrade id, so a rebuilt card keeps buying). */
function cardStep(dispatch: Dispatch, model: PanelModel, target: Element): HoldStep | null {
  const id = target.closest<HTMLElement>(".upg-card")?.dataset["upgradeId"];
  if (id === undefined) return null;
  return () => {
    const row = model.rowsById.get(id);
    if (!row?.affordable) return false;
    // The shell re-renders synchronously, so `rowsById` is fresh on the next step.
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
  } else if (target === dom.buyAll) {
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
