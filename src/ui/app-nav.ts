/**
 * App navigation across all three responsive shapes:
 *  - Phone (< 64rem): Haul-style bottom bar (Quick-Buy · Upgrades · Squawk) + full-height side view.
 *  - Medium desktop (64rem–79.99rem): right column with `Upgrades | Squawk` tabs.
 *  - Wide desktop (≥ 80rem) when `desktopOps` is provided: 3-pane IDE workbench where Squawk is
 *    reparented into `.ops-rail` below `.ops-card` and the right column stays permanently on Upgrades.
 */
import type { SquawkChannelId } from "../core/squawk-types";
import type { GameState } from "../core/state";
import { button, el, icon, srOnly, writeAttr, writeHidden, writeText } from "./dom";
import { revealedCategories } from "./disclosure";
import { formatBadge } from "./format";
import { unreadTotal } from "./squawk-model";
import { affordableCount } from "./upgrade-model";
import type { UiView } from "./view";

/** Phone view: the Code workspace or one full-height side view. */
export type AppView = "code" | SideTab;
/** Side panel tab (desktop column / phone full-height view). */
export type SideTab = "upgrades" | "squawk";

const DESKTOP_QUERY = "(min-width: 64rem)";
const WIDE_QUERY = "(min-width: 80rem)";
const TITLES: Readonly<Record<SideTab, string>> = { upgrades: "Upgrades", squawk: "Squawk" };

/** Panels the nav coordinates (owned and updated by the composition root). */
export interface AppNavPanels {
  readonly layout: HTMLElement;
  readonly workspace: HTMLElement;
  readonly upgrades: HTMLElement;
  readonly squawk: HTMLElement;
  /** The Next Upgrade quick-buy button, mounted first in the phone bar. */
  readonly quickBuy: HTMLElement;
  /** Called whenever Squawk becomes visible or is targeted by an alert. */
  readonly onSquawkShown: (channelId?: SquawkChannelId) => void;
  /** Optional desktop left-rail Ops card; enables 3-pane workbench at ≥ 80rem when mounted. */
  readonly desktopOps?: HTMLElement;
}

/** Nav view: `element` is the right side panel; mount `opsRail` (if non-null) and `bottomNav` in `.layout`. */
export interface AppNavView extends UiView {
  readonly bottomNav: HTMLElement;
  readonly opsRail: HTMLElement | null;
  show(view: AppView): void;
  openSquawk(channelId: SquawkChannelId): void;
}

interface NavTab {
  readonly button: HTMLButtonElement;
  readonly badge: HTMLSpanElement;
  readonly sr: HTMLSpanElement;
}

function buildNavTab(className: string, label: string, iconId: string, accent: boolean): NavTab {
  const node = button(className);
  const glyph = el("span", "glyph");
  glyph.setAttribute("aria-hidden", "true");
  const badge = el("span", accent ? "badge badge-accent" : "badge");
  badge.hidden = true;
  glyph.append(icon(iconId), badge);
  const sr = srOnly();
  node.append(glyph, el("span", "tab-lbl", label), sr);
  return { button: node, badge, sr };
}

function writeBadge(tab: NavTab, count: number, noun: string): void {
  const text = formatBadge(count);
  writeText(tab.badge, text);
  writeHidden(tab.badge, text === "");
  writeText(tab.sr, text ? `, ${text} ${noun}` : "");
}

function affordableTotal(state: GameState): number {
  return revealedCategories(state).reduce((sum, cat) => sum + affordableCount(state, cat), 0);
}

function buildPane(className: string, title: string, body: HTMLElement): HTMLDivElement {
  const pane = el("div", `panel ${className}`);
  pane.setAttribute("role", "region");
  pane.setAttribute("aria-label", title);
  pane.append(body);
  return pane;
}

class AppNavController {
  readonly side = el("aside", "side");
  readonly bottomNav = el("nav", "tabs app-bar");
  readonly opsRail: HTMLElement | null;
  private readonly navTabs: Readonly<Record<SideTab, NavTab>>;
  private readonly sideTabs: Readonly<Record<SideTab, NavTab>>;
  private readonly title = el("h2", "side-title");
  private readonly panes: Readonly<Record<SideTab, HTMLDivElement>>;
  private readonly desktopMedia = window.matchMedia(DESKTOP_QUERY);
  private readonly wideMedia = window.matchMedia(WIDE_QUERY);
  private view: AppView = "code";
  private sideTab: SideTab = "upgrades";
  private readonly onMediaChange = (): void => {
    this.sync();
  };

  constructor(private readonly panels: AppNavPanels) {
    this.navTabs = {
      upgrades: buildNavTab("tab bar-btn", "Upgrades", "up", false),
      squawk: buildNavTab("tab bar-btn", "Squawk", "squawk", true),
    };
    this.sideTabs = {
      upgrades: buildNavTab("side-tab", "Upgrades", "up", false),
      squawk: buildNavTab("side-tab", "Squawk", "squawk", true),
    };
    this.panes = {
      upgrades: buildPane("pane-upgrades", "Upgrades", panels.upgrades),
      squawk: buildPane("pane-squawk", "Squawk", panels.squawk),
    };
    this.opsRail = panels.desktopOps ? this.buildOpsRail(panels.desktopOps) : null;
    this.buildChrome();
    this.sync();
    this.desktopMedia.addEventListener("change", this.onMediaChange);
    this.wideMedia.addEventListener("change", this.onMediaChange);
    document.addEventListener("keydown", this.onKeyDown);
  }

  private isThreePane(): boolean {
    return this.opsRail !== null && this.wideMedia.matches;
  }

  private buildOpsRail(desktopOps: HTMLElement): HTMLElement {
    const rail = el("aside", "ops-rail");
    rail.setAttribute("aria-label", "Operations and Squawk");
    rail.append(desktopOps);
    return rail;
  }

  show(view: AppView, channelId?: SquawkChannelId): void {
    if (view === "squawk" && this.isThreePane()) {
      this.panels.onSquawkShown(channelId);
      return;
    }
    const previous = this.view;
    this.view = view;
    if (view !== "code") this.sideTab = view;
    this.sync();
    if (view === "squawk") this.panels.onSquawkShown(channelId);
    if (view === "code" && previous !== "code" && !this.desktopMedia.matches) {
      this.navTabs[previous].button.focus();
    }
  }

  private toggle(view: SideTab): void {
    this.show(this.view === view ? "code" : view);
  }

  selectSideTab(tab: SideTab): void {
    this.sideTab = tab;
    if (this.view !== "code") this.view = tab;
    this.sync();
    if (tab === "squawk") this.panels.onSquawkShown();
  }

  update(state: GameState): void {
    const affordable = affordableTotal(state);
    const unread = unreadTotal(state.squawk);
    writeBadge(this.navTabs.upgrades, affordable, "affordable");
    writeAttr(this.navTabs.upgrades.button, "data-afford", affordable > 0 ? "true" : null);
    writeBadge(this.sideTabs.upgrades, affordable, "affordable");
    writeBadge(this.navTabs.squawk, unread, "unread");
    writeBadge(this.sideTabs.squawk, unread, "unread");
  }

  destroy(): void {
    this.panels.workspace.inert = false;
    this.desktopMedia.removeEventListener("change", this.onMediaChange);
    this.wideMedia.removeEventListener("change", this.onMediaChange);
    document.removeEventListener("keydown", this.onKeyDown);
    this.opsRail?.remove();
    this.side.remove();
    this.bottomNav.remove();
  }

  private buildChrome(): void {
    this.bottomNav.setAttribute("aria-label", "Upgrades and Squawk");
    this.bottomNav.append(this.panels.quickBuy);
    for (const view of ["upgrades", "squawk"] as const) {
      const tab = this.navTabs[view];
      tab.button.dataset["view"] = view;
      tab.button.addEventListener("click", () => {
        this.toggle(view);
      });
      this.bottomNav.append(tab.button);
    }
    const head = el("div", "side-head");
    this.title.tabIndex = -1;
    const tabs = el("div", "side-tabs");
    tabs.setAttribute("role", "group");
    tabs.setAttribute("aria-label", "Side panel");
    for (const tab of ["upgrades", "squawk"] as const) {
      const node = this.sideTabs[tab];
      node.button.dataset["side"] = tab;
      node.button.addEventListener("click", () => {
        this.selectSideTab(tab);
      });
      tabs.append(node.button);
    }
    const close = button("icon-btn side-close");
    close.setAttribute("aria-label", "Back to code");
    close.append(icon("x"));
    close.addEventListener("click", () => {
      this.show("code");
    });
    head.append(tabs, this.title, close);
    this.side.append(head, this.panes.upgrades, this.panes.squawk);
  }

  private syncSquawkHost(threePane: boolean): void {
    if (threePane && this.opsRail !== null) {
      if (this.panels.squawk.parentElement !== this.opsRail) {
        this.opsRail.append(this.panels.squawk);
      }
      this.sideTab = "upgrades";
      return;
    }
    if (this.panels.squawk.parentElement !== this.panes.squawk) {
      this.panes.squawk.append(this.panels.squawk);
    }
  }

  private sync(): void {
    const { layout, workspace } = this.panels;
    const threePane = this.isThreePane();
    this.syncSquawkHost(threePane);
    writeAttr(layout, "data-workbench", threePane ? "3pane" : null);
    writeAttr(this.side, "aria-label", threePane ? "Upgrades" : "Upgrades and Squawk");
    writeAttr(layout, "data-view", this.view);
    writeAttr(layout, "data-side", this.sideTab);
    writeText(this.title, TITLES[this.sideTab]);
    for (const view of ["upgrades", "squawk"] as const) {
      writeAttr(this.navTabs[view].button, "aria-current", view === this.view ? "page" : null);
    }
    for (const tab of ["upgrades", "squawk"] as const) {
      const isOn = tab === this.sideTab;
      writeAttr(this.sideTabs[tab].button, "aria-pressed", String(isOn));
      writeAttr(this.panes[tab], "data-open", isOn ? "true" : null);
    }
    const coversWorkspace = this.view !== "code" && !this.desktopMedia.matches;
    const becameOpen = coversWorkspace && !workspace.inert;
    if (workspace.inert !== coversWorkspace) workspace.inert = coversWorkspace;
    if (becameOpen) this.title.focus();
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || this.view === "code" || this.desktopMedia.matches) return;
    if (event.defaultPrevented || document.querySelector("dialog[open]")) return;
    event.preventDefault();
    this.show("code");
  };
}

/** Creates the bottom nav, right side panel, and optional wide-desktop left ops rail. */
export function createAppNav(panels: AppNavPanels): AppNavView {
  const controller = new AppNavController(panels);
  return {
    element: controller.side,
    bottomNav: controller.bottomNav,
    opsRail: controller.opsRail,
    show: (view) => {
      controller.show(view);
    },
    openSquawk: (channelId) => {
      controller.show("squawk", channelId);
    },
    update: (state) => {
      controller.update(state);
    },
    destroy: () => {
      controller.destroy();
    },
  };
}
