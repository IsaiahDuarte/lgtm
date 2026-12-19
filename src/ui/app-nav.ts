/**
 * Unified v5 "Desks" app navigation across phone (<60rem) and desktop (>=60rem):
 *  - Phone: bottom bar `[lead slot (Quick-Buy / Back key)][Upgrades][Squawk]` + full-height views
 *    (`upgrades | squawk | career`), opener focus memory, scroll memory, and takeover auto-return.
 *  - Desktop: 2-pane workbench with a 3-tab ARIA rail (`Upgrades · Squawk · Career`) and a
 *    persistent `.rail-foot` Quick-Buy slot.
 */
import type { SquawkChannelId } from "../core/squawk-types";
import type { GameState } from "../core/state";
import { el, writeAttr, writeHidden, writeText } from "./dom";
import { createBarLead, type BarLeadView } from "./nav-back";
import {
  autoReturnAnnouncement,
  parseTakeoverKind,
  shouldAutoReturn,
  SIDE_TABS,
  sideTabLabel,
  type AppView,
  type BackTakeoverKind,
  type SideTab,
} from "./nav-model";
import { buildBarTabs, buildRailTabs, writeNavBadges, type BarTabMap } from "./nav-tabs";
import { claimableGolden } from "./notice-model";
import { pendingDecisionCount } from "./squawk-model";
import type { TablistView } from "./tablist";
import type { UiView } from "./view";

export type { AppView, SideTab } from "./nav-model";

const DESKTOP_QUERY = "(min-width: 60rem)";

export interface AppNavPanels {
  readonly layout: HTMLElement;
  readonly workspace: HTMLElement;
  readonly upgrades: HTMLElement;
  readonly squawk: HTMLElement;
  readonly career: HTMLElement;
  readonly quickBuy: HTMLElement;
  readonly railQuickBuy: HTMLElement;
  readonly onSquawkShown: (channelId?: SquawkChannelId) => void;
  readonly onCareerShown?: () => void;
  readonly onCareerHidden?: () => void;
  readonly hasUnreadCareer?: () => boolean;
  readonly onCareerExpandedChange?: (expanded: boolean) => void;
  readonly announce?: (text: string) => void;
}

export interface AppNavView extends UiView {
  readonly bottomNav: HTMLElement;
  show(view: AppView, opener?: HTMLElement | null): void;
  toggle(view: SideTab, opener?: HTMLElement | null): void;
  selectSide(tab: SideTab, focus?: boolean): void;
  openSquawk(channelId: SquawkChannelId): void;
  current(): AppView;
  side(): SideTab;
  isDesktop(): boolean;
}

function buildPane(tab: SideTab, body: HTMLElement): HTMLDivElement {
  const pane = el("div", `panel pane-${tab}`);
  pane.id = `pane-${tab}`;
  pane.setAttribute("role", "region");
  pane.setAttribute("aria-label", sideTabLabel(tab));
  pane.append(body);
  return pane;
}

function findScroller(pane: HTMLElement): HTMLElement {
  return pane.querySelector<HTMLElement>(".upg-list, .feed, .career-body") ?? pane;
}

class AppNavController implements AppNavView {
  readonly element = el("aside", "side");
  readonly bottomNav = el("nav", "tabs app-bar");
  private readonly barLead: BarLeadView;
  private readonly barTabs: BarTabMap;
  private readonly railTabs: TablistView<SideTab>;
  private readonly title = el("h2", "side-title sr-only");
  private readonly railFoot = el("div", "rail-foot");
  private readonly panes: Readonly<Record<SideTab, HTMLDivElement>>;
  private readonly scrollMemory = new Map<SideTab, number>();
  private readonly desktopMedia = window.matchMedia(DESKTOP_QUERY);
  private view: AppView = "code";
  private sideTab: SideTab = "upgrades";
  private opener: HTMLElement | null = null;
  private careerVisible = false;
  private hasPendingDecision = false;
  private lastTakeover: BackTakeoverKind | null = null;

  constructor(private readonly panels: AppNavPanels) {
    this.barLead = createBarLead(panels.quickBuy, () => {
      this.show("code");
    });
    this.barTabs = buildBarTabs((tab) => {
      const btn = tab === "squawk" ? this.barTabs.squawk.button : this.barTabs.upgrades.button;
      this.toggle(tab, btn);
    });
    this.railTabs = buildRailTabs((tab) => {
      this.selectSide(tab, false);
    });
    this.panes = {
      upgrades: buildPane("upgrades", panels.upgrades),
      squawk: buildPane("squawk", panels.squawk),
      career: buildPane("career", panels.career),
    };
    this.buildChrome();
    this.sync();
    this.desktopMedia.addEventListener("change", this.onMediaChange);
  }

  isDesktop(): boolean {
    return this.desktopMedia.matches;
  }
  current(): AppView {
    return this.view;
  }
  side(): SideTab {
    return this.sideTab;
  }

  openSquawk(channelId: SquawkChannelId): void {
    this.show("squawk", undefined, channelId);
  }

  show(view: AppView, opener?: HTMLElement | null, channelId?: SquawkChannelId): void {
    const prevView = this.view;
    this.saveScroll(this.sideTab);
    if (this.desktopMedia.matches) {
      if (view !== "code") this.sideTab = view;
    } else {
      if (view !== "code" && opener !== undefined) this.opener = opener;
      this.view = view;
      if (view !== "code") this.sideTab = view;
    }
    this.sync();
    this.restoreScroll(this.sideTab);
    if (view === "squawk") this.panels.onSquawkShown(channelId);
    if (view === "code" && prevView !== "code" && !this.desktopMedia.matches) {
      this.focusReturnTarget();
    }
  }

  toggle(view: SideTab, opener?: HTMLElement | null): void {
    if (this.desktopMedia.matches) this.selectSide(view, false);
    else this.show(this.view === view ? "code" : view, opener);
  }

  selectSide(tab: SideTab, focus = false): void {
    this.saveScroll(this.sideTab);
    this.sideTab = tab;
    if (!this.desktopMedia.matches && this.view !== "code") this.view = tab;
    this.sync();
    this.restoreScroll(tab);
    if (focus) this.railTabs.select(tab, true);
    if (tab === "squawk") this.panels.onSquawkShown();
  }

  update(state: GameState): void {
    const nextTakeover = parseTakeoverKind(this.panels.workspace.dataset["takeover"]);
    if (shouldAutoReturn(this.lastTakeover, nextTakeover, this.desktopMedia.matches, this.view)) {
      this.show("code");
      this.panels.announce?.(autoReturnAnnouncement(nextTakeover ?? "incident"));
    }
    this.lastTakeover = nextTakeover;
    this.barLead.update(nextTakeover, claimableGolden(state));
    const pending = pendingDecisionCount(state.squawk) > 0 || state.v9.teach.pendingOffer !== null;
    if (pending !== this.hasPendingDecision) {
      this.hasPendingDecision = pending;
      this.syncRailFoot();
    }
    writeNavBadges(this.barTabs, this.railTabs, state, this.panels.hasUnreadCareer?.() ?? false);
  }

  destroy(): void {
    this.panels.workspace.inert = false;
    this.desktopMedia.removeEventListener("change", this.onMediaChange);
    this.railTabs.destroy();
    this.element.remove();
    this.bottomNav.remove();
  }

  private buildChrome(): void {
    this.bottomNav.setAttribute("aria-label", "Desks");
    this.bottomNav.append(
      this.barLead.element,
      this.barTabs.upgrades.button,
      this.barTabs.squawk.button,
    );
    this.element.setAttribute("aria-label", "Side desks");
    this.title.tabIndex = -1;
    const head = el("div", "side-head");
    head.append(this.railTabs.element, this.title);
    this.railFoot.append(this.panels.railQuickBuy);
    this.element.append(
      head,
      this.panes.upgrades,
      this.panes.squawk,
      this.panes.career,
      this.railFoot,
    );
  }

  private sync(): void {
    const desktop = this.desktopMedia.matches;
    const { layout, workspace } = this.panels;
    writeAttr(layout, "data-view", this.view);
    writeAttr(layout, "data-side", this.sideTab);
    writeText(this.title, sideTabLabel(this.sideTab));
    this.railTabs.select(this.sideTab, false);
    this.syncBarAndPanes(desktop);
    this.syncRailFoot();
    this.syncVisibilityHooks(desktop);
    const covers = this.view !== "code" && !desktop;
    const becameOpen = covers && !workspace.inert;
    if (workspace.inert !== covers) workspace.inert = covers;
    if (becameOpen) this.title.focus();
  }

  private syncBarAndPanes(desktop: boolean): void {
    for (const id of ["upgrades", "squawk"] as const) {
      writeAttr(
        this.barTabs[id].button,
        "aria-current",
        !desktop && this.view === id ? "page" : "false",
      );
    }
    for (const spec of SIDE_TABS) {
      const pane = this.panes[spec.id];
      writeAttr(pane, "data-open", spec.id === this.sideTab ? "true" : null);
      writeAttr(pane, "role", desktop ? "tabpanel" : "region");
      writeAttr(pane, "aria-labelledby", desktop ? `side-tab-${spec.id}` : null);
      writeAttr(pane, "aria-label", desktop ? null : spec.label);
    }
  }

  private syncRailFoot(): void {
    writeHidden(
      this.railFoot,
      this.sideTab === "upgrades" || (this.sideTab === "squawk" && this.hasPendingDecision),
    );
  }

  private syncVisibilityHooks(desktop: boolean): void {
    const squawkShown = this.sideTab === "squawk" && (this.view === "squawk" || desktop);
    writeAttr(this.panels.squawk, "data-shown", String(squawkShown));
    const nextCareer = this.sideTab === "career" && (this.view === "career" || desktop);
    this.panels.onCareerExpandedChange?.(nextCareer);
    if (nextCareer && !this.careerVisible) this.panels.onCareerShown?.();
    else if (!nextCareer && this.careerVisible) this.panels.onCareerHidden?.();
    this.careerVisible = nextCareer;
  }

  private saveScroll(tab: SideTab): void {
    this.scrollMemory.set(tab, findScroller(this.panes[tab]).scrollTop);
  }

  private restoreScroll(tab: SideTab): void {
    const saved = this.scrollMemory.get(tab);
    if (saved === undefined) return;
    requestAnimationFrame(() => {
      findScroller(this.panes[tab]).scrollTop = saved;
    });
  }

  private focusReturnTarget(): void {
    const target = this.opener;
    this.opener = null;
    if (target?.isConnected) {
      target.focus();
      return;
    }
    this.panels.workspace.querySelector<HTMLButtonElement>("button.dock-primary")?.focus();
  }

  private readonly onMediaChange = (): void => {
    this.view = "code";
    this.sync();
  };
}

/** Creates the bottom bar and responsive side rail. */
export function createAppNav(panels: AppNavPanels): AppNavView {
  return new AppNavController(panels);
}
