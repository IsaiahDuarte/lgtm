/**
 * Pure navigation model for the v5 "Desks" architecture: views, rail tabs, global shortcuts,
 * phone lead-slot Back-key copy/banding during takeovers, auto-return truth table, and accessible
 * tab labels. DOM-free so Vitest covers every branch in Node.
 */
import type { SpriteIconId } from "./icon-ids";
import type { HostTakeoverKind } from "./takeover-model";

export type SideTab = "upgrades" | "squawk" | "career";
export type AppView = "code" | SideTab;
export type NavShortcutTarget = AppView | "help" | "settings";
export type BackTakeoverKind = HostTakeoverKind | "result";
export type BackTakeoverBand = "incident" | "boss" | "conflict" | "finale";

export interface SideTabSpec {
  readonly id: SideTab;
  readonly label: string;
  readonly iconId: SpriteIconId;
  readonly shortcut: string;
  readonly panelId: string;
}

export const SIDE_TABS: readonly SideTabSpec[] = [
  { id: "upgrades", label: "Upgrades", iconId: "up", shortcut: "2", panelId: "pane-upgrades" },
  { id: "squawk", label: "Squawk", iconId: "squawk", shortcut: "3", panelId: "pane-squawk" },
  { id: "career", label: "Career", iconId: "career", shortcut: "4", panelId: "pane-career" },
];

export const BAR_TABS: readonly SideTabSpec[] = SIDE_TABS.filter((tab) => tab.id !== "career");

const SIDE_TAB_LABELS: Readonly<Record<SideTab, string>> = {
  upgrades: "Upgrades",
  squawk: "Squawk",
  career: "Career",
};

export function sideTabLabel(tab: SideTab): string {
  return SIDE_TAB_LABELS[tab];
}

export function isSideTab(value: string | undefined): value is SideTab {
  return value === "upgrades" || value === "squawk" || value === "career";
}

export function parseTakeoverKind(raw: string | undefined): BackTakeoverKind | null {
  if (raw === undefined) return null;
  switch (raw) {
    case "incident":
    case "boss":
    case "audit":
    case "conflict":
    case "rewrite":
    case "jobhop":
    case "finale":
    case "result":
      return raw;
    default:
      return null;
  }
}

export function navShortcut(key: string): NavShortcutTarget | null {
  switch (key) {
    case "1":
      return "code";
    case "2":
      return "upgrades";
    case "3":
      return "squawk";
    case "4":
      return "career";
    case "?":
      return "help";
    case ",":
      return "settings";
    default:
      return null;
  }
}

export interface BackKeyModel {
  readonly label: string;
  readonly sub: string;
  readonly iconId: SpriteIconId;
  readonly band: BackTakeoverBand | null;
}

const DEFAULT_BACK_KEY: BackKeyModel = {
  label: "Code",
  sub: "Back to coding",
  iconId: "back",
  band: null,
};

const TAKEOVER_BACK_KEYS: Readonly<Record<BackTakeoverKind, BackKeyModel>> = {
  incident: {
    label: "Incident",
    sub: "Back to incident",
    iconId: "incident-siren",
    band: "incident",
  },
  result: {
    label: "Incident",
    sub: "Back to incident",
    iconId: "incident-siren",
    band: "incident",
  },
  boss: {
    label: "Boss",
    sub: "Back to boss fight",
    iconId: "boss-shield",
    band: "boss",
  },
  audit: {
    label: "Audit",
    sub: "Back to audit",
    iconId: "boss-audit",
    band: "boss",
  },
  conflict: {
    label: "Conflict",
    sub: "Back to merge conflict",
    iconId: "merge-conflict",
    band: "conflict",
  },
  rewrite: {
    label: "Rewrite",
    sub: "Back to rewrite",
    iconId: "rewrite",
    band: "boss",
  },
  jobhop: {
    label: "Offer",
    sub: "Back to offer",
    iconId: "job-hop-offer",
    band: null,
  },
  finale: {
    label: "The PR",
    sub: "Back to finale",
    iconId: "finale-rocket",
    band: "finale",
  },
};

export function backKeyModel(kind: BackTakeoverKind | null): BackKeyModel {
  return kind === null ? DEFAULT_BACK_KEY : TAKEOVER_BACK_KEYS[kind];
}

export function autoReturnAnnouncement(kind: BackTakeoverKind): string {
  return `${TAKEOVER_BACK_KEYS[kind].label}: back to code`;
}

/** True when a takeover just started (null -> kind) on phone while viewing a side panel. */
export function shouldAutoReturn(
  prev: BackTakeoverKind | null,
  next: BackTakeoverKind | null,
  isDesktop: boolean,
  view: AppView,
): boolean {
  return !isDesktop && prev === null && next !== null && view !== "code";
}

export interface TabBadgeState {
  readonly kind: "none" | "count" | "accent" | "dot";
  readonly count: number;
}

export function formatBadgeCount(count: number): string {
  return count > 99 ? "99+" : String(count);
}

export function tabAriaLabel(tab: SideTab, badge: TabBadgeState): string {
  const base = SIDE_TAB_LABELS[tab];
  if (badge.kind === "none") return base;
  if (badge.kind === "dot") return `${base}, new`;
  const count = Math.max(0, Math.floor(badge.count));
  if (count <= 0) return base;
  if (tab === "upgrades") return `${base}, ${String(count)} affordable`;
  if (tab === "squawk") {
    return `${base}, ${String(count)} ${count === 1 ? "needs" : "need"} a decision`;
  }
  return `${base}, ${String(count)} new`;
}
