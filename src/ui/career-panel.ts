/**
 * Inline Career panel (`section.career-panel`, mounted inside `.pane-career`):
 * 4 flat-chrome ARIA tabs via `tablist.ts` (`Badges` · `Stats` · `Endings` · `Leaders`),
 * session-remembered active tab, unseen accent dots, offline CareerRecords, and opt-in
 * global Leaderboard sync. Never covers the real-time playfield on desktop.
 */
import { V1_ACHIEVEMENTS } from "../core/content/act23/achievements";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import type { BoardSyncPort, CareerLeadersTab, LeaderboardClientPort } from "./career-leaders";
import { createCareerLeadersTab } from "./career-leaders";
import type { CareerRecordsView, CareerStatsTab, PersonalBestKey } from "./career-stats";
import { createCareerStatsTab, EMPTY_CAREER_RECORDS } from "./career-stats";
import type { CareerBadgesTab, CareerEndingsTab } from "./career-trophies";
import { createCareerBadgesTab, createCareerEndingsTab } from "./career-trophies";
import { el, writeHidden } from "./dom";
import { buildTablist, type TablistView, type TabSpec } from "./tablist";
import type { UiContext, UiView } from "./view";

export type CareerTabId = "badges" | "stats" | "endings" | "leaders";

export interface CareerPanelOptions {
  readonly getRecords?: (() => CareerRecordsView) | undefined;
  readonly onMarkPbsSeen?: (() => void) | undefined;
  readonly onReturnToCode?: (() => void) | undefined;
  readonly leaderboard?:
    { readonly client: LeaderboardClientPort; readonly sync: BoardSyncPort } | undefined;
  readonly announce?: ((text: string) => void) | undefined;
}

export interface CareerPanelView extends UiView {
  selectTab(tab: CareerTabId, focus?: boolean): void;
  show(): void;
  hide(): void;
  /** Backs out of Badge detail if open; returns true when handled. */
  backOut(requireFocusWithin?: boolean): boolean;
  unseenCount(): number;
}

const CAREER_TABS: readonly [TabSpec<CareerTabId>, ...TabSpec<CareerTabId>[]] = [
  {
    id: "badges",
    label: "Badges",
    count: `0/${String(V1_ACHIEVEMENTS.length)}`,
    panelId: "career-panel-badges",
  },
  { id: "stats", label: "Stats", panelId: "career-panel-stats" },
  { id: "endings", label: "Endings", panelId: "career-panel-endings" },
  { id: "leaders", label: "Leaders", panelId: "career-panel-leaders" },
];

function buildPanels(): ReadonlyMap<CareerTabId, HTMLDivElement> {
  const map = new Map<CareerTabId, HTMLDivElement>();
  for (const spec of CAREER_TABS) {
    const panel = el("div", "career-tabpanel");
    panel.setAttribute("role", "tabpanel");
    panel.id = `career-panel-${spec.id}`;
    panel.setAttribute("aria-labelledby", `career-tab-${spec.id}`);
    panel.hidden = spec.id !== "badges";
    map.set(spec.id, panel);
  }
  return map;
}

class CareerPanelController implements CareerPanelView {
  readonly element = el("section", "career-panel");
  private readonly tablist: TablistView<CareerTabId>;
  private readonly body = el("div", "career-body");
  private readonly panels: ReadonlyMap<CareerTabId, HTMLDivElement>;
  private readonly badgesTab: CareerBadgesTab | null;
  private readonly statsTab: CareerStatsTab | null;
  private readonly endingsTab: CareerEndingsTab | null;
  private readonly leadersTab: CareerLeadersTab | null;
  private activeTab: CareerTabId = "badges";
  private visible = false;
  private destroyed = false;
  private lastState: GameState | null = null;
  private readonly unseenBadges = new Set<string>();
  private shownNewBadges = new Set<string>();
  private shownNewStickers = new Set<string>();
  private shownNewPbs = new Set<PersonalBestKey>();
  private readonly dispatch: UiContext["dispatch"];

  constructor(
    ctx: UiContext,
    private readonly options: CareerPanelOptions,
  ) {
    this.dispatch = ctx.dispatch;
    this.tablist = buildTablist<CareerTabId>({
      label: "Career sections",
      idPrefix: "career-tab",
      className: "career-tabs",
      tabClass: "career-tab",
      initialId: "badges",
      tabs: CAREER_TABS,
      onSelect: (id) => {
        this.activateTab(id);
      },
    });
    this.panels = buildPanels();
    const badgesEl = this.panels.get("badges");
    const statsEl = this.panels.get("stats");
    const endingsEl = this.panels.get("endings");
    const leadersEl = this.panels.get("leaders");
    this.badgesTab = badgesEl ? createCareerBadgesTab(badgesEl) : null;
    this.statsTab = statsEl ? createCareerStatsTab(statsEl) : null;
    this.endingsTab = endingsEl
      ? createCareerEndingsTab(endingsEl, ctx.dispatch, () => {
          this.options.onReturnToCode?.();
        })
      : null;
    this.leadersTab = this.mountLeaders(leadersEl ?? null);
    this.body.append(...this.panels.values());
    this.element.append(this.tablist.element, this.body);
  }

  selectTab(tab: CareerTabId, focus = false): void {
    this.tablist.select(tab, focus);
    this.activateTab(tab);
  }

  show(): void {
    this.visible = true;
    this.activateTab(this.activeTab);
  }

  hide(): void {
    this.visible = false;
    this.leadersTab?.hide();
    this.leadersTab?.reset();
    this.shownNewBadges.clear();
    this.shownNewStickers.clear();
    this.shownNewPbs.clear();
  }

  backOut(requireFocusWithin = false): boolean {
    if (!this.visible || this.activeTab !== "badges") return false;
    if (requireFocusWithin) {
      const active = document.activeElement;
      if (!(active instanceof Node) || !this.element.contains(active)) return false;
    }
    return this.badgesTab?.back() === true;
  }

  unseenCount(): number {
    const unseenStickers = this.lastState?.v6.stickers.unseen.length ?? 0;
    return this.unseenBadges.size + unseenStickers + this.readRecords().unseenPbKeys.length;
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.lastState = state;
    for (const ev of events) {
      if (ev.type === "AchievementUnlocked") this.unseenBadges.add(ev.achievementId);
      if (ev.type === "StickerDropped" && this.visible && this.activeTab === "badges") {
        this.shownNewStickers.add(ev.stickerId);
        this.markStickersSeenAsync();
      }
    }
    if (!this.visible) return;
    this.paintTabChrome(state);
    this.renderActiveTab();
  }

  destroy(): void {
    this.destroyed = true;
    this.tablist.destroy();
    this.leadersTab?.destroy();
    this.element.remove();
  }

  private mountLeaders(panel: HTMLDivElement | null): CareerLeadersTab | null {
    if (panel === null) return null;
    if (this.options.leaderboard) {
      return createCareerLeadersTab(panel, {
        client: this.options.leaderboard.client,
        sync: this.options.leaderboard.sync,
        announce: this.options.announce,
      });
    }
    panel.append(el("p", "career-empty", "Global leaderboard is offline in this environment."));
    return null;
  }

  private readRecords(): CareerRecordsView {
    return this.options.getRecords?.() ?? EMPTY_CAREER_RECORDS;
  }

  private paintTabChrome(state: GameState | null): void {
    const count = state ? state.achievements.length : 0;
    const records = this.readRecords();
    const total = V1_ACHIEVEMENTS.length;
    this.tablist.setCount("badges", `${String(count)}/${String(total)}`);
    const unseenStickers = state ? state.v6.stickers.unseen.length : 0;
    const badgesNew =
      this.activeTab !== "badges" && (this.unseenBadges.size > 0 || unseenStickers > 0);
    const statsNew = this.activeTab !== "stats" && records.unseenPbKeys.length > 0;
    this.tablist.setBadge("badges", badgesNew ? "dot" : "none");
    this.tablist.setBadge("stats", statsNew ? "dot" : "none");
    this.tablist.setAccessibleLabel(
      "badges",
      `Badges, ${String(count)} of ${String(total)}${badgesNew ? ", new" : ""}`,
    );
    this.tablist.setAccessibleLabel("stats", statsNew ? "Stats, new" : "Stats");
    for (const [id, panel] of this.panels) writeHidden(panel, id !== this.activeTab);
  }

  private renderActiveTab(): void {
    if (!this.lastState) return;
    if (this.activeTab === "badges") {
      this.badgesTab?.render(this.lastState, this.shownNewBadges, this.shownNewStickers);
    } else if (this.activeTab === "stats") {
      this.statsTab?.render(this.readRecords(), this.lastState, this.shownNewPbs);
    } else if (this.activeTab === "endings") this.endingsTab?.render(this.lastState);
    else this.leadersTab?.update();
  }

  private activateTab(id: CareerTabId): void {
    if (this.activeTab === "leaders" && id !== "leaders") this.leadersTab?.hide();
    this.activeTab = id;
    if (this.visible) {
      if (id === "badges") {
        this.shownNewBadges = new Set(this.unseenBadges);
        this.unseenBadges.clear();
        const unseenStickers = this.lastState?.v6.stickers.unseen ?? [];
        if (unseenStickers.length > 0) {
          this.shownNewStickers = new Set(unseenStickers);
          this.markStickersSeenAsync();
        }
      } else if (id === "stats") {
        this.shownNewPbs = new Set(this.readRecords().unseenPbKeys);
        this.options.onMarkPbsSeen?.();
      }
    }
    this.paintTabChrome(this.lastState);
    if (!this.visible) return;
    this.renderActiveTab();
    if (id === "leaders") this.leadersTab?.show();
  }

  private markStickersSeenAsync(): void {
    queueMicrotask(() => {
      if (!this.destroyed) this.dispatch({ type: "MarkStickersSeen" });
    });
  }
}

/** Creates the inline Career panel (`section.career-panel`) mounted inside `.pane-career`. */
export function createCareerPanel(
  ctx: UiContext,
  options: CareerPanelOptions = {},
): CareerPanelView {
  return new CareerPanelController(ctx, options);
}
