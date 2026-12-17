/**
 * Icon-driven Career / Trophy Case Modal (`dialog.modal.career-modal`), modeled on Haul `room.js`.
 * 4 WAI-ARIA tabs: `Badges (N/30)` | `Career Stats` | `Endings` | `Leaders`.
 * Decoupled from blocking Acts 2-3 decision overlays; supports Esc detail-back, NEW dots,
 * offline CareerRecords, and opt-in global Leaderboard sync.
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
import { button, el, icon, srOnly, writeAttr, writeHidden, writeText } from "./dom";
import type { UiContext, UiView } from "./view";

export type CareerTabId = "badges" | "stats" | "endings" | "leaders";

export interface CareerModalOptions {
  readonly getRecords?: (() => CareerRecordsView) | undefined;
  readonly onMarkPbsSeen?: (() => void) | undefined;
  readonly leaderboard?:
    { readonly client: LeaderboardClientPort; readonly sync: BoardSyncPort } | undefined;
  readonly announce?: ((text: string) => void) | undefined;
}

export interface CareerModalView extends UiView {
  open(opener?: HTMLElement | null, tab?: CareerTabId): void;
  close(): void;
  isOpen(): boolean;
  /** Number of unseen badges + unseen personal bests (for the header trophy dot). */
  unseenCount(): number;
}

interface TabSpec {
  readonly id: CareerTabId;
  readonly label: string;
  readonly iconId: string;
}

const TABS: readonly TabSpec[] = [
  { id: "badges", label: "Badges", iconId: "medal" },
  { id: "stats", label: "Career Stats", iconId: "chart" },
  { id: "endings", label: "Endings", iconId: "flag" },
  { id: "leaders", label: "Leaders", iconId: "podium" },
];

interface TabEntry {
  readonly spec: TabSpec;
  readonly btn: HTMLButtonElement;
  readonly labelEl: HTMLSpanElement;
  readonly dot: HTMLSpanElement;
  readonly newSr: HTMLSpanElement;
  readonly panel: HTMLDivElement;
}

function buildHead(onClose: () => void) {
  const head = el("header", "modal-head career-head");
  const title = el("h2", "modal-title", "Career & Trophies");
  title.id = "career-modal-title";
  const closeBtn = button("icon-btn");
  closeBtn.setAttribute("aria-label", "Close career modal");
  closeBtn.append(icon("x"));
  closeBtn.addEventListener("click", onClose);
  head.append(icon("trophy"), title, el("span", "spacer"), closeBtn);
  return { head, closeBtn };
}

function buildTabs(onSelect: (id: CareerTabId) => void) {
  const tablist = el("div", "career-tabs");
  tablist.setAttribute("role", "tablist");
  tablist.setAttribute("aria-label", "Career sections");
  const entries: TabEntry[] = TABS.map((spec) => {
    const btn = button("career-tab");
    btn.setAttribute("role", "tab");
    btn.id = `career-tab-${spec.id}`;
    btn.setAttribute("aria-controls", `career-panel-${spec.id}`);
    btn.setAttribute("aria-selected", "false");
    btn.tabIndex = -1;
    const labelEl = el("span", "career-tab-lbl", spec.label);
    const dot = el("span", "career-dot");
    dot.setAttribute("aria-hidden", "true");
    dot.hidden = true;
    const newSr = srOnly();
    btn.append(icon(spec.iconId, "icon-sm"), labelEl, dot, newSr);
    btn.addEventListener("click", () => {
      onSelect(spec.id);
    });
    const panel = el("div", "modal-body career-panel");
    panel.setAttribute("role", "tabpanel");
    panel.id = `career-panel-${spec.id}`;
    panel.setAttribute("aria-labelledby", btn.id);
    panel.hidden = true;
    tablist.append(btn);
    return { spec, btn, labelEl, dot, newSr, panel };
  });
  return { tablist, entries };
}

function roveIndex(key: string, idx: number, len: number): number | null {
  if (key === "ArrowRight") return (idx + 1) % len;
  if (key === "ArrowLeft") return (idx - 1 + len) % len;
  if (key === "Home") return 0;
  if (key === "End") return len - 1;
  return null;
}

class CareerModalController implements CareerModalView {
  readonly element = el("dialog", "modal career-modal");
  private readonly closeBtn: HTMLButtonElement;
  private readonly tablist: HTMLDivElement;
  private readonly entries: readonly TabEntry[];
  private readonly badgesTab: CareerBadgesTab | null;
  private readonly statsTab: CareerStatsTab | null;
  private readonly endingsTab: CareerEndingsTab | null;
  private readonly leadersTab: CareerLeadersTab | null;
  private activeTab: CareerTabId = "badges";
  private opener: HTMLElement | null = null;
  private lastState: GameState | null = null;
  private readonly unseenBadges = new Set<string>();
  private shownNewBadges = new Set<string>();
  private shownNewPbs = new Set<PersonalBestKey>();

  constructor(
    ctx: UiContext,
    private readonly options: CareerModalOptions,
  ) {
    this.element.setAttribute("aria-labelledby", "career-modal-title");
    const { head, closeBtn } = buildHead(() => {
      this.close();
    });
    this.closeBtn = closeBtn;
    const { tablist, entries } = buildTabs((id) => {
      this.selectTab(id);
    });
    this.tablist = tablist;
    this.entries = entries;
    const byId = new Map(entries.map((entry) => [entry.spec.id, entry.panel]));
    this.badgesTab = byId.has("badges") ? createCareerBadgesTab(byId.get("badges") ?? head) : null;
    this.statsTab = byId.has("stats") ? createCareerStatsTab(byId.get("stats") ?? head) : null;
    const endingsPanel = byId.get("endings");
    this.endingsTab = endingsPanel
      ? createCareerEndingsTab(endingsPanel, ctx.dispatch, () => {
          this.close();
        })
      : null;
    this.leadersTab = this.mountLeaders(byId.get("leaders") ?? null);
    this.element.append(head, tablist, ...entries.map((entry) => entry.panel));
    this.bindEvents();
  }

  open(targetOpener: HTMLElement | null = null, tab?: CareerTabId): void {
    if (this.element.open || !this.element.isConnected) return;
    this.opener = targetOpener;
    this.element.showModal();
    this.selectTab(tab ?? this.activeTab);
    this.closeBtn.focus();
  }
  close(): void {
    if (this.element.open) this.element.close();
  }
  isOpen(): boolean {
    return this.element.open;
  }
  unseenCount(): number {
    return this.unseenBadges.size + this.readRecords().unseenPbKeys.length;
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.lastState = state;
    for (const ev of events) {
      if (ev.type === "AchievementUnlocked") this.unseenBadges.add(ev.achievementId);
    }
    if (!this.element.open) return;
    this.paintTabChrome(state);
    this.renderActiveTab();
  }

  destroy(): void {
    this.tablist.removeEventListener("keydown", this.onTabKeyDown);
    this.element.removeEventListener("cancel", this.onCancel);
    this.element.removeEventListener("click", this.onBackdropClick);
    this.element.removeEventListener("close", this.onCloseEvent);
    this.leadersTab?.destroy();
    this.close();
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

  private bindEvents(): void {
    this.tablist.addEventListener("keydown", this.onTabKeyDown);
    this.element.addEventListener("cancel", this.onCancel);
    this.element.addEventListener("click", this.onBackdropClick);
    this.element.addEventListener("close", this.onCloseEvent);
  }

  private readRecords(): CareerRecordsView {
    return this.options.getRecords?.() ?? EMPTY_CAREER_RECORDS;
  }

  private paintTabChrome(state: GameState | null): void {
    const count = state ? state.achievements.length : 0;
    const records = this.readRecords();
    for (const entry of this.entries) {
      const on = entry.spec.id === this.activeTab;
      writeAttr(entry.btn, "aria-selected", String(on));
      entry.btn.tabIndex = on ? 0 : -1;
      writeHidden(entry.panel, !on);
      if (entry.spec.id === "badges") {
        const hasNew = !on && this.unseenBadges.size > 0;
        writeText(entry.labelEl, `Badges (${String(count)}/${String(V1_ACHIEVEMENTS.length)})`);
        writeHidden(entry.dot, !hasNew);
        writeText(entry.newSr, hasNew ? ", new items" : "");
      } else if (entry.spec.id === "stats") {
        const hasNew = !on && records.unseenPbKeys.length > 0;
        writeHidden(entry.dot, !hasNew);
        writeText(entry.newSr, hasNew ? ", new items" : "");
      }
    }
  }

  private renderActiveTab(): void {
    if (!this.lastState) return;
    if (this.activeTab === "badges") this.badgesTab?.render(this.lastState, this.shownNewBadges);
    else if (this.activeTab === "stats") {
      this.statsTab?.render(this.readRecords(), this.lastState, this.shownNewPbs);
    } else if (this.activeTab === "endings") this.endingsTab?.render(this.lastState);
    else this.leadersTab?.update();
  }

  private selectTab(id: CareerTabId): void {
    if (this.activeTab === "leaders" && id !== "leaders") this.leadersTab?.hide();
    this.activeTab = id;
    if (id === "badges") {
      this.shownNewBadges = new Set(this.unseenBadges);
      this.unseenBadges.clear();
    } else if (id === "stats") {
      this.shownNewPbs = new Set(this.readRecords().unseenPbKeys);
      this.options.onMarkPbsSeen?.();
    }
    this.paintTabChrome(this.lastState);
    this.renderActiveTab();
    if (id === "leaders") this.leadersTab?.show();
  }

  private readonly onTabKeyDown = (event: KeyboardEvent): void => {
    const idx = this.entries.findIndex((e) => e.spec.id === this.activeTab);
    const nextIdx = roveIndex(event.key, idx, this.entries.length);
    if (nextIdx === null) return;
    event.preventDefault();
    const next = this.entries[nextIdx];
    if (!next) return;
    this.selectTab(next.spec.id);
    next.btn.focus();
  };

  private readonly onCancel = (event: Event): void => {
    event.preventDefault();
    if (this.activeTab === "badges" && this.badgesTab?.back()) return;
    this.close();
  };

  private readonly onBackdropClick = (event: MouseEvent): void => {
    if (event.target === this.element) this.close();
  };

  private readonly onCloseEvent = (): void => {
    this.leadersTab?.hide();
    this.leadersTab?.reset();
    this.badgesTab?.reset();
    this.shownNewBadges.clear();
    this.shownNewPbs.clear();
    if (this.opener?.isConnected) this.opener.focus();
    this.opener = null;
  };
}

/** Creates the tabbed Career & Trophies `<dialog class="modal career-modal">`. */
export function createCareerModal(
  ctx: UiContext,
  options: CareerModalOptions = {},
): CareerModalView {
  return new CareerModalController(ctx, options);
}
