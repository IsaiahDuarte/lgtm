/**
 * Settings modal (`dialog.modal.settings-modal`): Theme, Uncensored, Reduced motion, Large text,
 * Easy mode, Keyboard & SFX volume sliders, Haptics, 3 Save Slots (switch/reset/export/import),
 * and Export Playtest Log. Emits clean typed `SettingsCallbacks` while Easy mode dispatches
 * `UpdateSetting` directly into `core.step()`.
 */
import type { GameState } from "../core/state";
import { button, el, icon, writeText } from "./dom";
import { buildSection, buildSlider, buildSwitch, buildThemeControl } from "./settings-controls";
import type { SliderControl, SwitchControl, ThemeControl } from "./settings-controls";
import { createSaveSlotsView } from "./settings-slots";
import type {
  SaveSlotCallbacks,
  SaveSlotIndex,
  SaveSlotSummary,
  SaveSlotsView,
} from "./settings-slots";
import type { UiContext, UiView } from "./view";

export type { SaveSlotIndex, SaveSlotSummary };

let settingsSeq = 0;

/** Device + presentation settings snapshot read by the Settings modal. */
export interface SettingsSnapshot {
  readonly theme: "dark" | "light";
  readonly uncensoredChat: boolean;
  readonly reducedMotion: boolean;
  readonly largeText: boolean;
  readonly highContrast?: boolean;
  readonly keyboardVolume: number;
  readonly sfxVolume: number;
  readonly haptics: boolean;
  readonly keyboardShortcuts?: boolean;
  readonly slots: readonly SaveSlotSummary[];
}

/** Typed callbacks the Settings modal raises for device prefs, saves and playtest export. */
export interface SettingsCallbacks extends SaveSlotCallbacks {
  readonly getSnapshot: () => SettingsSnapshot;
  readonly onThemeChange: (theme: "dark" | "light") => void;
  readonly onUncensoredChange: (enabled: boolean) => void;
  readonly onReducedMotionChange: (enabled: boolean) => void;
  readonly onLargeTextChange: (enabled: boolean) => void;
  readonly onHighContrastChange?: ((enabled: boolean) => void) | undefined;
  readonly onKeyboardVolumeChange: (volume: number) => void;
  readonly onSfxVolumeChange: (volume: number) => void;
  readonly onHapticsChange: (enabled: boolean) => void;
  readonly onKeyboardShortcutsChange?: ((enabled: boolean) => void) | undefined;
  readonly onExportPlaytestLog: () => void;
  readonly onOpenHelp?: ((opener: HTMLElement | null) => void) | undefined;
}

/** Settings modal lifecycle view. */
export interface SettingsModalView extends UiView {
  open(opener?: HTMLElement | null): void;
  close(): void;
  refresh(): void;
}

interface SettingsControls {
  readonly theme: ThemeControl;
  readonly uncensored: SwitchControl;
  readonly reducedMotion: SwitchControl;
  readonly largeText: SwitchControl;
  readonly highContrast: SwitchControl;
  readonly easyMode: SwitchControl;
  readonly shortcuts: SwitchControl;
  readonly keyboardVol: SliderControl;
  readonly sfxVol: SliderControl;
  readonly haptics: SwitchControl;
}

type DisplaySwitches = Pick<SettingsControls, "reducedMotion" | "largeText" | "highContrast">;

function createDisplaySwitches(
  callbacks: SettingsCallbacks,
  onRefresh: () => void,
): DisplaySwitches {
  const sw = (label: string, hint: string, onChange: (v: boolean) => void): SwitchControl =>
    buildSwitch(label, hint, (v) => {
      onChange(v);
      onRefresh();
    });
  return {
    reducedMotion: sw("Reduced motion", "Disable animations, particles and shake", (v) => {
      callbacks.onReducedMotionChange(v);
    }),
    largeText: sw("Large text", "Scale UI and editor type by 15%", (v) => {
      callbacks.onLargeTextChange(v);
    }),
    highContrast: sw("High contrast", "Stronger text, borders and focus rings", (v) => {
      callbacks.onHighContrastChange?.(v);
    }),
  };
}

function createControls(
  prefix: string,
  callbacks: SettingsCallbacks,
  onEasyMode: (value: boolean) => void,
  onRefresh: () => void,
): SettingsControls {
  return {
    theme: buildThemeControl((theme) => {
      callbacks.onThemeChange(theme);
      onRefresh();
    }),
    uncensored: buildSwitch("Uncensored chat", "Show unmasked profanity in Squawk", (v) => {
      callbacks.onUncensoredChange(v);
      onRefresh();
    }),
    ...createDisplaySwitches(callbacks, onRefresh),
    easyMode: buildSwitch(
      "Easy mode",
      "Highlight likely root-cause lines in incidents",
      onEasyMode,
    ),
    shortcuts: buildSwitch("Keyboard shortcuts", "Enable Space, R and ? hotkeys", (v) => {
      callbacks.onKeyboardShortcutsChange?.(v);
      onRefresh();
    }),
    keyboardVol: buildSlider(`${prefix}-kbd`, "Keyboard volume", callbacks.onKeyboardVolumeChange),
    sfxVol: buildSlider(`${prefix}-sfx`, "SFX volume", callbacks.onSfxVolumeChange),
    haptics: buildSwitch("Haptics", "Subtle vibration on supported devices", (v) => {
      callbacks.onHapticsChange(v);
      onRefresh();
    }),
  };
}

class SettingsController {
  readonly dialog = el("dialog", "modal settings-modal");
  private readonly closeBtn = button("icon-btn");
  private readonly status = el("p", "settings-status");
  private readonly controls: SettingsControls;
  private readonly slots: SaveSlotsView;
  private opener: HTMLElement | null = null;
  private lastEasyMode = false;

  constructor(
    private readonly ctx: UiContext,
    private readonly callbacks: SettingsCallbacks,
  ) {
    settingsSeq += 1;
    const prefix = `settings-${String(settingsSeq)}`;
    this.dialog.setAttribute("aria-labelledby", `${prefix}-title`);
    this.status.setAttribute("role", "status");
    this.status.setAttribute("aria-live", "polite");
    this.controls = createControls(
      prefix,
      callbacks,
      (value) => {
        this.ctx.dispatch({ type: "UpdateSetting", patch: { key: "easyMode", value } });
        this.lastEasyMode = value;
        this.controls.easyMode.setChecked(value);
      },
      () => {
        this.refresh();
      },
    );
    this.slots = createSaveSlotsView(callbacks, (message) => {
      writeText(this.status, message);
      this.refresh();
    });
    this.mountBody(`${prefix}-title`);
    this.bindDialogEvents();
  }

  open(opener: HTMLElement | null = null): void {
    if (this.dialog.open || !this.dialog.isConnected) return;
    this.opener = opener;
    writeText(this.status, "");
    this.slots.resetConfirmState();
    this.refresh();
    this.dialog.showModal();
    this.closeBtn.focus();
  }

  close(): void {
    if (this.dialog.open) this.dialog.close();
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
    this.controls.haptics.setChecked(snap.haptics);
    this.slots.update(snap.slots);
  }

  update(state: GameState): void {
    this.lastEasyMode = state.settings.easyMode;
    if (this.dialog.open) this.controls.easyMode.setChecked(state.settings.easyMode);
  }

  destroy(): void {
    this.slots.destroy();
    if (this.dialog.open) this.dialog.close();
    this.dialog.remove();
  }

  private buildHelpSection(): HTMLElement {
    const helpRow = el("div", "settings-help-row");
    const howToPlayBtn = button("btn", "How to Play");
    howToPlayBtn.addEventListener("click", () => {
      const returnFocus = this.opener;
      this.opener = null;
      this.close();
      this.callbacks.onOpenHelp?.(returnFocus);
    });
    helpRow.append(howToPlayBtn);
    return buildSection("Help", helpRow);
  }

  private mountBody(titleId: string): void {
    const head = el("header", "modal-head");
    const title = el("h2", "modal-title", "Settings");
    title.id = titleId;
    this.closeBtn.setAttribute("aria-label", "Close settings");
    this.closeBtn.autofocus = true;
    this.closeBtn.append(icon("x"));
    head.append(icon("settings"), title, el("span", "spacer"), this.closeBtn);

    const exportLogBtn = button("btn settings-log-btn", "Export playtest log");
    exportLogBtn.addEventListener("click", () => {
      this.callbacks.onExportPlaytestLog();
      writeText(this.status, "Playtest log exported.");
    });

    const c = this.controls;
    const body = el("div", "modal-body settings-body");
    body.append(
      buildSection(
        "Display & accessibility",
        c.theme.row,
        c.largeText.row,
        c.highContrast.row,
        c.reducedMotion.row,
        c.uncensored.row,
        c.easyMode.row,
        c.shortcuts.row,
      ),
      buildSection("Audio & haptics", c.keyboardVol.row, c.sfxVol.row, c.haptics.row),
      this.buildHelpSection(),
      buildSection("Save slots", this.slots.element),
      buildSection("Diagnostics", exportLogBtn, this.status),
    );
    this.dialog.append(head, body);
  }

  private bindDialogEvents(): void {
    this.closeBtn.addEventListener("click", () => {
      this.close();
    });
    this.dialog.addEventListener("click", (event) => {
      if (event.target === this.dialog) this.close();
    });
    this.dialog.addEventListener("close", () => {
      this.slots.resetConfirmState();
      if (this.opener?.isConnected) this.opener.focus();
      this.opener = null;
    });
  }
}

/** Creates the Settings modal dialog (`dialog.modal.settings-modal`). */
export function createSettingsModal(
  ctx: UiContext,
  callbacks: SettingsCallbacks,
): SettingsModalView {
  const controller = new SettingsController(ctx, callbacks);
  return {
    element: controller.dialog,
    open: (opener) => {
      controller.open(opener);
    },
    close: () => {
      controller.close();
    },
    refresh: () => {
      controller.refresh();
    },
    update: (state) => {
      controller.update(state);
    },
    destroy: () => {
      controller.destroy();
    },
  };
}
