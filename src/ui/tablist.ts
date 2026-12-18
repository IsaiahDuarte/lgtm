/**
 * Shared ARIA roving-focus tablist helper (WAI-ARIA Tabs pattern, automatic activation).
 * Used by the desktop rail, Career, Settings, Guide, and Leaderboard board strips so every
 * tablist shares identical keyboard navigation (Arrow/Home/End wrapping) and ARIA wiring.
 */
import { button, el, icon, writeAttr, writeClass, writeHidden, writeText } from "./dom";
import type { SpriteIconId } from "./icon-ids";

export type TabOrientation = "horizontal" | "vertical";
export type TabBadgeKind = "none" | "count" | "accent" | "dot";

export interface TabSpec<TId extends string = string> {
  readonly id: TId;
  readonly label: string;
  readonly ariaLabel?: string;
  readonly iconId?: SpriteIconId;
  readonly count?: string;
  readonly shortcut?: string;
  readonly panelId?: string;
  readonly dataset?: Readonly<Record<string, string>>;
}

export interface TablistOptions<TId extends string> {
  readonly label: string;
  readonly idPrefix: string;
  readonly tabs: readonly [TabSpec<TId>, ...TabSpec<TId>[]];
  readonly orientation?: TabOrientation;
  readonly className?: string;
  readonly tabClass?: string;
  readonly initialId?: TId;
  readonly onSelect: (id: TId, byUser: boolean) => void;
}

export interface TablistView<TId extends string> {
  readonly element: HTMLDivElement;
  readonly buttons: ReadonlyMap<TId, HTMLButtonElement>;
  selected(): TId;
  select(id: TId, focus?: boolean): void;
  setBadge(id: TId, kind: TabBadgeKind, text?: string): void;
  setCount(id: TId, text: string): void;
  setAccessibleLabel(id: TId, ariaLabel: string | null): void;
  destroy(): void;
}

/** Pure roving index calculation for ArrowLeft/Right (or Up/Down) + Home/End. */
export function nextTabIndex(
  current: number,
  count: number,
  key: string,
  orientation: TabOrientation = "horizontal",
): number | null {
  if (count <= 0) return null;
  const prevKey = orientation === "vertical" ? "ArrowUp" : "ArrowLeft";
  const nextKey = orientation === "vertical" ? "ArrowDown" : "ArrowRight";
  if (key === prevKey) return (current - 1 + count) % count;
  if (key === nextKey) return (current + 1) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

interface TabSlots {
  readonly btn: HTMLButtonElement;
  readonly count: HTMLSpanElement | null;
  readonly badge: HTMLSpanElement;
}

function buildTabButton<TId extends string>(
  tab: TabSpec<TId>,
  idPrefix: string,
  tabClass: string,
): TabSlots {
  const btn = button(tabClass ? `tl-tab ${tabClass}` : "tl-tab");
  btn.id = `${idPrefix}-${tab.id}`;
  btn.setAttribute("role", "tab");
  btn.setAttribute("aria-selected", "false");
  btn.setAttribute("tabindex", "-1");
  if (tab.panelId) btn.setAttribute("aria-controls", tab.panelId);
  if (tab.ariaLabel) btn.setAttribute("aria-label", tab.ariaLabel);
  if (tab.shortcut) btn.setAttribute("aria-keyshortcuts", tab.shortcut);
  if (tab.dataset) {
    for (const [k, v] of Object.entries(tab.dataset)) btn.dataset[k] = v;
  }
  const head = el("span", "tl-tab-main");
  if (tab.iconId) head.append(icon(tab.iconId, "tl-tab-ico"));
  head.append(el("span", "tl-tab-lbl", tab.label));
  const badge = el("span", "badge tl-tab-badge");
  badge.hidden = true;
  badge.setAttribute("aria-hidden", "true");
  head.append(badge);
  btn.append(head);
  let count: HTMLSpanElement | null = null;
  if (tab.count !== undefined) {
    count = el("span", "tl-tab-count num", tab.count);
    btn.append(count);
  }
  return { btn, count, badge };
}

function applySelection<TId extends string>(
  tabs: readonly TabSpec<TId>[],
  slots: ReadonlyMap<TId, TabSlots>,
  active: TId,
): void {
  for (const tab of tabs) {
    const entry = slots.get(tab.id);
    if (!entry) continue;
    const isOn = tab.id === active;
    writeAttr(entry.btn, "aria-selected", isOn ? "true" : "false");
    writeAttr(entry.btn, "tabindex", isOn ? "0" : "-1");
  }
}

function writeTabBadge(entry: TabSlots, kind: TabBadgeKind, text: string): void {
  writeHidden(entry.badge, kind === "none");
  writeClass(entry.badge, "badge-accent", kind === "accent" || kind === "dot");
  writeClass(entry.badge, "badge-dot", kind === "dot");
  writeText(entry.badge, kind === "dot" || kind === "none" ? "" : text);
}

function populateTabs<TId extends string>(
  root: HTMLDivElement,
  options: TablistOptions<TId>,
  onPick: (id: TId) => void,
): { slots: Map<TId, TabSlots>; buttons: Map<TId, HTMLButtonElement> } {
  const slots = new Map<TId, TabSlots>();
  const buttons = new Map<TId, HTMLButtonElement>();
  for (const tab of options.tabs) {
    const entry = buildTabButton(tab, options.idPrefix, options.tabClass ?? "");
    entry.btn.addEventListener("click", () => {
      onPick(tab.id);
    });
    slots.set(tab.id, entry);
    buttons.set(tab.id, entry.btn);
    root.append(entry.btn);
  }
  return { slots, buttons };
}

function bindTabKeydown<TId extends string>(
  root: HTMLDivElement,
  tabs: readonly TabSpec<TId>[],
  orientation: TabOrientation,
  getActive: () => TId,
  onPick: (id: TId) => void,
): () => void {
  const onKeyDown = (event: KeyboardEvent): void => {
    const idx = tabs.findIndex((t) => t.id === getActive());
    const next = nextTabIndex(idx, tabs.length, event.key, orientation);
    const target = next === null ? undefined : tabs[next];
    if (!target) return;
    event.preventDefault();
    onPick(target.id);
  };
  root.addEventListener("keydown", onKeyDown);
  return () => {
    root.removeEventListener("keydown", onKeyDown);
  };
}

class TablistController<TId extends string> implements TablistView<TId> {
  readonly element: HTMLDivElement;
  readonly buttons: ReadonlyMap<TId, HTMLButtonElement>;
  private readonly slots: ReadonlyMap<TId, TabSlots>;
  private readonly unbind: () => void;
  private active: TId;

  constructor(private readonly options: TablistOptions<TId>) {
    const orientation = options.orientation ?? "horizontal";
    this.element = el("div", options.className ? `tl-tabs ${options.className}` : "tl-tabs");
    this.element.setAttribute("role", "tablist");
    this.element.setAttribute("aria-label", options.label);
    if (orientation === "vertical") this.element.setAttribute("aria-orientation", "vertical");
    this.active = options.initialId ?? options.tabs[0].id;
    const built = populateTabs(this.element, options, (id) => {
      this.activate(id, false, true);
    });
    this.slots = built.slots;
    this.buttons = built.buttons;
    applySelection(options.tabs, this.slots, this.active);
    this.unbind = bindTabKeydown(
      this.element,
      options.tabs,
      orientation,
      () => this.active,
      (id) => {
        this.activate(id, true, true);
      },
    );
  }

  selected(): TId {
    return this.active;
  }

  select(id: TId, focus = false): void {
    this.activate(id, focus, false);
  }

  setBadge(id: TId, kind: TabBadgeKind, text = ""): void {
    const entry = this.slots.get(id);
    if (entry) writeTabBadge(entry, kind, text);
  }

  setCount(id: TId, text: string): void {
    const count = this.slots.get(id)?.count;
    if (count) writeText(count, text);
  }

  setAccessibleLabel(id: TId, ariaLabel: string | null): void {
    const btn = this.slots.get(id)?.btn;
    if (btn) writeAttr(btn, "aria-label", ariaLabel);
  }

  destroy(): void {
    this.unbind();
  }

  private activate(id: TId, focus: boolean, byUser: boolean): void {
    if (!this.slots.has(id)) return;
    this.active = id;
    applySelection(this.options.tabs, this.slots, this.active);
    if (focus) this.slots.get(id)?.btn.focus();
    if (byUser) this.options.onSelect(id, true);
  }
}

export function buildTablist<TId extends string>(options: TablistOptions<TId>): TablistView<TId> {
  return new TablistController(options);
}
