/**
 * Bottom thumb zone (`div.thumb-bar`, `display: contents`): the Quick-Buy strip (only affordable or
 * nearly-affordable upgrades, never at second 0), the dark Prompt command bar (`prompt-button.ts`),
 * and the mobile bottom tabs. Skills / Practices tabs appear once their currency is earned. Guarded
 * DOM writes only.
 */
import type { UpgradeCategory } from "../core/domain-types";
import type { GameState } from "../core/state";
import {
  button,
  el,
  icon,
  srOnly,
  writeAttr,
  writeClass,
  writeHidden,
  writeStyle,
  writeText,
} from "./dom";
import { formatBadge } from "./format";
import { createPromptButton } from "./prompt-button";
import type { PromptButton } from "./prompt-button";
import { unreadTotal } from "./squawk-model";
import { isCategoryRevealed, quickBuyPicks } from "./disclosure";
import { affordableCount } from "./upgrade-model";
import type { UpgradeRow } from "./upgrade-model";
import { formatPrice } from "./upgrades-format";
import type { UiContext, UiView } from "./view";

const QUICKBUY_SLOTS = 3;
const PERCENT = 100;

/** Mobile bottom tab identifiers. */
export type ThumbTab = UpgradeCategory | "squawk";

/** Callbacks raised when the player picks a mobile tab (or taps an unaffordable quick-buy). */
export interface ThumbBarCallbacks {
  readonly onSelectTab: (tab: ThumbTab) => void;
}

/** Thumb bar view; lets the layout highlight whichever mobile sheet is currently open. */
export interface ThumbBarView extends UiView {
  setActiveTab(tab: ThumbTab | null): void;
}

interface QuickBuySlot {
  readonly element: HTMLButtonElement;
  readonly iconWrap: HTMLSpanElement;
  readonly name: HTMLSpanElement;
  readonly price: HTMLSpanElement;
  readonly progress: HTMLSpanElement;
  row: UpgradeRow | null;
}

interface TabNodes {
  readonly id: ThumbTab;
  readonly button: HTMLButtonElement;
  readonly badge: HTMLSpanElement;
  readonly sr: HTMLSpanElement;
}

interface TabSpec {
  readonly id: ThumbTab;
  readonly label: string;
  readonly glyphText?: string;
  readonly iconId?: string;
  readonly isAccent: boolean;
}

const TAB_SPECS: readonly TabSpec[] = [
  { id: "tools", label: "Tools", glyphText: "$", isAccent: false },
  { id: "skills", label: "Skills", glyphText: "XP", isAccent: false },
  { id: "practices", label: "Practices", iconId: "book", isAccent: false },
  { id: "squawk", label: "Squawk", iconId: "hash", isAccent: true },
];

function quickBuyAriaLabel(row: UpgradeRow, isNext: boolean): string {
  const price = formatPrice(row.cost, row.def.currency);
  if (row.affordable) {
    return isNext ? `Next buy: ${row.name} for ${price}` : `Buy ${row.name} for ${price}`;
  }
  const pct = Math.round(row.progress * PERCENT);
  return `${row.name}, ${price}, ${String(pct)} percent saved`;
}

function buildQuickBuySlot(onTap: (slot: QuickBuySlot) => void): QuickBuySlot {
  const element = button("qb");
  const nameWrap = el("span", "name");
  const iconWrap = el("span", "k-lbl");
  iconWrap.setAttribute("aria-hidden", "true");
  iconWrap.append(icon("up"));
  const name = el("span");
  nameWrap.append(iconWrap, name);
  const price = el("span", "price");
  const progress = el("span", "progress");
  progress.setAttribute("aria-hidden", "true");
  element.append(nameWrap, price, progress);
  const slot: QuickBuySlot = { element, iconWrap, name, price, progress, row: null };
  element.addEventListener("click", () => {
    onTap(slot);
  });
  return slot;
}

function updateQuickBuySlot(slot: QuickBuySlot, row: UpgradeRow | undefined, index: number): void {
  slot.row = row ?? null;
  writeHidden(slot.element, row === undefined);
  if (row === undefined) return;
  const isNext = index === 0 && row.affordable;
  writeClass(slot.element, "next", isNext);
  writeClass(slot.element, "cant", !row.affordable);
  writeHidden(slot.iconWrap, !isNext);
  writeText(slot.name, row.name);
  writeText(slot.price, formatPrice(row.cost, row.def.currency));
  writeHidden(slot.progress, row.affordable);
  if (!row.affordable) writeStyle(slot.element, "--p", row.progress.toFixed(3));
  writeAttr(slot.element, "aria-label", quickBuyAriaLabel(row, isNext));
}

function buildTab(spec: TabSpec, onSelect: (tab: ThumbTab) => void): TabNodes {
  const node = button("tab");
  const glyph = el("span", "glyph");
  glyph.setAttribute("aria-hidden", "true");
  if (spec.glyphText !== undefined) glyph.append(document.createTextNode(spec.glyphText));
  if (spec.iconId !== undefined) glyph.append(icon(spec.iconId));
  const badge = el("span", spec.isAccent ? "badge badge-accent" : "badge");
  badge.hidden = true;
  glyph.append(badge);
  const sr = srOnly();
  node.append(glyph, document.createTextNode(spec.label), sr);
  node.addEventListener("click", () => {
    onSelect(spec.id);
  });
  return { id: spec.id, button: node, badge, sr };
}

function updateTabBadge(tab: TabNodes, count: number, noun: string): void {
  const text = formatBadge(count);
  writeText(tab.badge, text);
  writeHidden(tab.badge, text === "");
  writeText(tab.sr, text ? `, ${text} ${noun}` : "");
}

function updateTabs(tabs: readonly TabNodes[], state: GameState): void {
  for (const tab of tabs) {
    if (tab.id === "squawk") {
      updateTabBadge(tab, unreadTotal(state.squawk), "unread");
    } else {
      writeHidden(tab.button, !isCategoryRevealed(state, tab.id));
      updateTabBadge(tab, affordableCount(state, tab.id), "affordable");
    }
  }
}

function buildQuickBuyBar(
  ctx: UiContext,
  callbacks: ThumbBarCallbacks,
): { readonly bar: HTMLDivElement; readonly slots: readonly QuickBuySlot[] } {
  const bar = el("div", "quickbuy");
  const slots = Array.from({ length: QUICKBUY_SLOTS }, () =>
    buildQuickBuySlot((slot) => {
      const { row } = slot;
      if (!row) return;
      if (row.affordable) {
        ctx.dispatch({ type: "BuyUpgrade", category: row.def.category, upgradeId: row.def.id });
      } else {
        callbacks.onSelectTab(row.def.category);
      }
    }),
  );
  bar.append(...slots.map((slot) => slot.element));
  return { bar, slots };
}

/** Creates the thumb-zone bar (Quick-Buy + Prompt bar + mobile navigation tabs). */
export function createThumbBar(ctx: UiContext, callbacks: ThumbBarCallbacks): ThumbBarView {
  const root = el("div", "thumb-bar");
  const thumb = el("section", "thumb");
  thumb.setAttribute("aria-label", "Actions");
  const { bar: quickBuyBar, slots } = buildQuickBuyBar(ctx, callbacks);
  const promptButton: PromptButton = createPromptButton(ctx.dispatch);
  thumb.append(quickBuyBar, promptButton.element);

  const nav = el("nav", "tabs");
  nav.setAttribute("aria-label", "Panels");
  const tabs = TAB_SPECS.map((spec) => buildTab(spec, callbacks.onSelectTab));
  nav.append(...tabs.map((tab) => tab.button));
  root.append(thumb, nav);

  return {
    element: root,
    setActiveTab(activeTab) {
      for (const tab of tabs) {
        writeAttr(tab.button, "aria-current", tab.id === activeTab ? "page" : null);
      }
    },
    update(state) {
      const picks = quickBuyPicks(state, QUICKBUY_SLOTS);
      writeHidden(quickBuyBar, picks.length === 0);
      slots.forEach((slot, index) => {
        updateQuickBuySlot(slot, picks[index], index);
      });
      promptButton.update(state);
      updateTabs(tabs, state);
    },
    destroy() {
      promptButton.destroy();
      root.remove();
    },
  };
}
