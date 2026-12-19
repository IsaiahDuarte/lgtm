/**
 * Settings modal (`dialog.modal.settings-modal.is-sheet`): 4 flat-chrome ARIA tabs via `tablist.ts`
 * (`Display` · `Sound` · `Play` · `Saves`), session-remembered active tab, full-screen sheet with
 * sticky Done footer below 40rem, and fixed desktop height so switching tabs never jumps.
 */
import type { GameState } from "../core/state";
import { button, el, icon, writeHidden, writeText } from "./dom";
import type { SelectOption } from "./settings-controls";
import { buildSettingsPanels, type SettingsControlBag } from "./settings-panels";
import { createSaveSlotsView, type SaveSlotsView } from "./settings-slots";
import type {
  SaveSlotIndex,
  SaveSlotSummary,
  SettingsCallbacks,
  SettingsModalView,
  SettingsSnapshot,
  SettingsTabId,
} from "./settings-types";
import { buildTablist, type TablistView, type TabSpec } from "./tablist";
import type { UiContext } from "./view";

export type {
  SaveSlotIndex,
  SaveSlotSummary,
  SettingsCallbacks,
  SettingsModalView,
  SettingsSnapshot,
  SettingsTabId,
};

let settingsSeq = 0;
let lastSettingsTab: SettingsTabId = "display";

const DEFAULT_MUSIC_VOL = 0.45;
const FALLBACK_TRACKS: readonly SelectOption[] = [{ id: "auto", label: "Auto (match act)" }];
const SETTINGS_TABS: readonly [TabSpec<SettingsTabId>, ...TabSpec<SettingsTabId>[]] = [
  { id: "display", label: "Display", panelId: "set-panel-display" },
  { id: "sound", label: "Sound", panelId: "set-panel-sound" },
  { id: "play", label: "Play", panelId: "set-panel-play" },
  { id: "saves", label: "Saves", panelId: "set-panel-saves" },
];

function buildModalChrome(titleId: string, onClose: () => void, onOpenHelp: () => void) {
  const head = el("header", "modal-head");
  const title = el("h2", "modal-title", "Settings");
  title.id = titleId;
  const helpBtn = button("btn settings-help-btn");
  helpBtn.setAttribute("aria-keyshortcuts", "?");
  helpBtn.title = "How to play (?)";
  helpBtn.append(icon("help", "icon-xs"), el("span", "", "How to play"));
  helpBtn.addEventListener("click", onOpenHelp);
  const closeBtn = button("icon-btn");
  closeBtn.setAttribute("aria-label", "Close settings");
  closeBtn.append(icon("x"));
  closeBtn.addEventListener("click", onClose);
  head.append(icon("settings"), title, el("span", "spacer"), helpBtn, closeBtn);

  const foot = el("footer", "modal-foot");
  const doneBtn = button("tactile-btn", "Done");
  doneBtn.addEventListener("click", onClose);
  foot.append(doneBtn);
  return { head, closeBtn, foot };
}

class SettingsController implements SettingsModalView {
  readonly element = el("dialog", "modal settings-modal is-sheet");
  private readonly closeBtn: HTMLButtonElement;
  private readonly status = el("p", "settings-status");
  private readonly tablist: TablistView<SettingsTabId>;
  private readonly controls: SettingsControlBag;
  private readonly panels: ReadonlyMap<SettingsTabId, HTMLDivElement>;
  private readonly slots: SaveSlotsView;
  private opener: HTMLElement | null = null;
  private helpOpener: ((opener: HTMLElement | null) => void) | null = null;
  private lastEasyMode = false;

  constructor(
    private readonly ctx: UiContext,
    private readonly callbacks: SettingsCallbacks,
  ) {
    this.helpOpener = callbacks.onOpenHelp ?? null;
    settingsSeq += 1;
    const prefix = `settings-${String(settingsSeq)}`;
    this.element.setAttribute("aria-labelledby", `${prefix}-title`);
    this.status.setAttribute("role", "status");
    this.status.setAttribute("aria-live", "polite");
    const chrome = buildModalChrome(
      `${prefix}-title`,
      () => {
        this.close();
      },
      () => {
        this.openHelp();
      },
    );
    this.closeBtn = chrome.closeBtn;
    this.tablist = this.createTablist();
    this.slots = this.createSlots();
    const built = this.createPanels(prefix);
    this.controls = built.controls;
    this.panels = built.panels;
    const body = el("div", "modal-body settings-body");
    body.append(...this.panels.values());
    this.element.append(chrome.head, this.tablist.element, body, chrome.foot);
    this.selectTab(lastSettingsTab);
    this.bindEvents();
  }

  private createTablist(): TablistView<SettingsTabId> {
    return buildTablist<SettingsTabId>({
      label: "Settings sections",
      idPrefix: "set-tab",
      className: "modal-tabs settings-tabs",
      tabClass: "set-tab",
      initialId: lastSettingsTab,
      tabs: SETTINGS_TABS,
      onSelect: (id) => {
        this.selectTab(id);
      },
    });
  }

  private createSlots(): SaveSlotsView {
    return createSaveSlotsView(
      this.callbacks,
      (msg) => {
        writeText(this.status, msg);
        this.refresh();
      },
      (slot) => {
        this.close();
        this.callbacks.onAnnounce?.(`Loaded slot ${String(slot + 1)}`);
      },
    );
  }

  private createPanels(prefix: string) {
    return buildSettingsPanels({
      prefix,
      callbacks: this.callbacks,
      slots: this.slots,
      status: this.status,
      onEasyMode: (value) => {
        this.ctx.dispatch({ type: "UpdateSetting", patch: { key: "easyMode", value } });
        this.lastEasyMode = value;
        this.controls.easyMode.setChecked(value);
      },
      onRefresh: () => {
        this.refresh();
      },
      onOpenShortcuts: () => {
        const returnFocus = this.opener;
        this.opener = null;
        this.close();
        this.callbacks.onOpenShortcuts?.(returnFocus);
      },
      onExportLog: () => {
        this.callbacks.onExportPlaytestLog();
        writeText(this.status, "Playtest log exported.");
      },
    });
  }

  open(opener: HTMLElement | null = null, tab?: SettingsTabId): void {
    if (this.element.open || !this.element.isConnected) return;
    this.opener = opener;
    writeText(this.status, "");
    this.slots.resetConfirmState();
    this.selectTab(tab ?? lastSettingsTab);
    this.refresh();
    this.element.showModal();
    this.closeBtn.focus();
  }

  close(): void {
    if (this.element.open) this.element.close();
  }

  setHelpOpener(onOpenHelp: (opener: HTMLElement | null) => void): void {
    this.helpOpener = onOpenHelp;
  }

  private openHelp(): void {
    const returnFocus = this.opener;
    this.opener = null;
    this.close();
    this.helpOpener?.(returnFocus);
  }

  refresh(): void {
    const snap = this.callbacks.getSnapshot();
    this.controls.theme.setTheme(snap.theme);
    this.controls.uncensored.setChecked(snap.uncensoredChat);
    this.controls.reducedMotion.setChecked(snap.reducedMotion);
    this.controls.largeText.setChecked(snap.largeText);
    this.controls.highContrast.setChecked(snap.highContrast === true);
    this.controls.easyMode.setChecked(this.lastEasyMode);
    this.controls.shortcuts.setChecked(snap.keyboardShortcuts !== false);
    this.controls.keyboardVol.setValue(snap.keyboardVolume);
    this.controls.sfxVol.setValue(snap.sfxVolume);
    this.controls.musicVol.setValue(snap.musicVolume ?? DEFAULT_MUSIC_VOL);
    this.controls.musicTrack.setOptions(snap.musicTrackOptions ?? FALLBACK_TRACKS);
    this.controls.musicTrack.setValue(snap.musicTrack ?? "auto");
    this.controls.haptics.setChecked(snap.haptics);
    this.slots.update(snap.slots);
  }

  update(state: GameState): void {
    this.lastEasyMode = state.settings.easyMode;
    if (this.element.open) this.controls.easyMode.setChecked(state.settings.easyMode);
  }

  destroy(): void {
    this.tablist.destroy();
    this.slots.destroy();
    if (this.element.open) this.element.close();
    this.element.remove();
  }

  private selectTab(id: SettingsTabId): void {
    lastSettingsTab = id;
    this.tablist.select(id, false);
    for (const [panelId, node] of this.panels) writeHidden(node, panelId !== id);
  }

  private bindEvents(): void {
    this.element.addEventListener("click", (event) => {
      if (event.target === this.element) this.close();
    });
    this.element.addEventListener("close", () => {
      this.slots.resetConfirmState();
      if (this.opener?.isConnected) this.opener.focus();
      this.opener = null;
    });
  }
}

/** Creates the 4-tab Settings modal dialog (`dialog.modal.settings-modal.is-sheet`). */
export function createSettingsModal(
  ctx: UiContext,
  callbacks: SettingsCallbacks,
): SettingsModalView {
  return new SettingsController(ctx, callbacks);
}
