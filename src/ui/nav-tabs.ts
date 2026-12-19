/**
 * Builds the phone bottom-bar tabs (flat chrome, no tactile-btn) and the desktop rail tablist
 * (shared roving `tablist.ts`), and writes unified badges (§2.3) + accessible labels across both.
 */
import type { GameState } from "../core/state";
import { revealedCategories } from "./disclosure";
import { button, el, icon, writeAttr, writeClass, writeHidden, writeText } from "./dom";
import {
  BAR_TABS,
  formatBadgeCount,
  SIDE_TABS,
  tabAriaLabel,
  type SideTab,
  type SideTabSpec,
  type TabBadgeState,
} from "./nav-model";
import { attentionCount, hasAmbientUnread } from "./squawk-attention";
import { buildTablist, type TabBadgeKind, type TablistView } from "./tablist";
import { affordableCount } from "./upgrade-model";

export interface BarTabNode {
  readonly id: "upgrades" | "squawk";
  readonly button: HTMLButtonElement;
  readonly badge: HTMLSpanElement;
}

export type BarTabMap = Readonly<Record<"upgrades" | "squawk", BarTabNode>>;

function buildOneBarTab(spec: SideTabSpec, onToggle: (tab: SideTab) => void): BarTabNode {
  const node = button("tab bar-btn");
  node.dataset["view"] = spec.id;
  node.setAttribute("aria-keyshortcuts", spec.shortcut);
  node.setAttribute("aria-label", spec.label);
  const glyph = el("span", "glyph");
  glyph.setAttribute("aria-hidden", "true");
  const badge = el("span", spec.id === "squawk" ? "badge badge-accent" : "badge");
  badge.hidden = true;
  glyph.append(icon(spec.iconId), badge);
  const lbl = el("span", "lbl tab-lbl", spec.label);
  lbl.setAttribute("aria-hidden", "true");
  node.append(glyph, lbl);
  node.addEventListener("click", () => {
    onToggle(spec.id);
  });
  const id = spec.id === "squawk" ? "squawk" : "upgrades";
  return { id, button: node, badge };
}

/** Builds the two flat-chrome phone bar tabs (Upgrades and Squawk). */
export function buildBarTabs(onToggle: (tab: SideTab) => void): BarTabMap {
  const upgSpec = BAR_TABS[0];
  const sqSpec = BAR_TABS[1];
  const fallbackUpg: SideTabSpec = {
    id: "upgrades",
    label: "Upgrades",
    iconId: "up",
    shortcut: "2",
    panelId: "pane-upgrades",
  };
  const fallbackSq: SideTabSpec = {
    id: "squawk",
    label: "Squawk",
    iconId: "squawk",
    shortcut: "3",
    panelId: "pane-squawk",
  };
  return {
    upgrades: buildOneBarTab(upgSpec ?? fallbackUpg, onToggle),
    squawk: buildOneBarTab(sqSpec ?? fallbackSq, onToggle),
  };
}

/** Builds the desktop 3-tab rail tablist (`Upgrades · Squawk · Career`) with roving focus. */
export function buildRailTabs(
  onSelect: (tab: SideTab, byUser: boolean) => void,
): TablistView<SideTab> {
  const tabs = SIDE_TABS.map((spec) => ({
    id: spec.id,
    label: spec.label,
    ariaLabel: spec.label,
    iconId: spec.iconId,
    shortcut: spec.shortcut,
    panelId: spec.panelId,
    dataset: { side: spec.id },
  }));
  const [first, ...rest] = tabs;
  if (!first) throw new Error("SIDE_TABS must not be empty");
  return buildTablist<SideTab>({
    label: "Side desks",
    idPrefix: "side-tab",
    className: "side-tabs",
    tabClass: "side-tab",
    initialId: "upgrades",
    tabs: [first, ...rest],
    onSelect,
  });
}

function affordableTotal(state: GameState): number {
  return revealedCategories(state).reduce((sum, cat) => sum + affordableCount(state, cat), 0);
}

function writeBarBadge(tab: BarTabNode, badge: TabBadgeState): void {
  const isDot = badge.kind === "dot";
  const isNone = badge.kind === "none";
  writeHidden(tab.badge, isNone);
  writeClass(tab.badge, "badge-accent", tab.id === "squawk" || badge.kind === "accent" || isDot);
  writeClass(tab.badge, "badge-dot", isDot);
  writeText(tab.badge, isNone || isDot ? "" : formatBadgeCount(badge.count));
  writeAttr(tab.button, "aria-label", tabAriaLabel(tab.id, badge));
}

function badgeKindForRail(badge: TabBadgeState): TabBadgeKind {
  return badge.kind;
}

function applyRailBadge(rail: TablistView<SideTab>, id: SideTab, badge: TabBadgeState): void {
  const text =
    badge.kind === "count" || badge.kind === "accent" ? formatBadgeCount(badge.count) : "";
  rail.setBadge(id, badgeKindForRail(badge), text);
  rail.setAccessibleLabel(id, tabAriaLabel(id, badge));
}

/** Synchronizes Upgrades, Squawk, and Career badges across phone bar and desktop rail. */
export function writeNavBadges(
  bar: BarTabMap,
  rail: TablistView<SideTab>,
  state: GameState,
  careerUnseen: boolean,
): void {
  const affordable = affordableTotal(state);
  const upgBadge: TabBadgeState =
    affordable > 0 ? { kind: "count", count: affordable } : { kind: "none", count: 0 };

  const teachOfferCount = state.v9.teach.pendingOffer !== null ? 1 : 0;
  const attention = attentionCount(state.squawk) + teachOfferCount;
  const ambient = hasAmbientUnread(state.squawk);
  let sqBadge: TabBadgeState = { kind: "none", count: 0 };
  if (attention > 0) sqBadge = { kind: "accent", count: attention };
  else if (ambient) sqBadge = { kind: "dot", count: 0 };

  const careerBadge: TabBadgeState = careerUnseen
    ? { kind: "dot", count: 0 }
    : { kind: "none", count: 0 };

  writeBarBadge(bar.upgrades, upgBadge);
  writeAttr(bar.upgrades.button, "data-afford", affordable > 0 ? "true" : null);
  writeBarBadge(bar.squawk, sqBadge);

  applyRailBadge(rail, "upgrades", upgBadge);
  applyRailBadge(rail, "squawk", sqBadge);
  applyRailBadge(rail, "career", careerBadge);
}
