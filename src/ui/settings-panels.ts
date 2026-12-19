/**
 * Settings 4-tab panel builders (`Display` · `Sound` · `Play` · `Saves`) for `settings-modal.ts`.
 * Keeps each tab <= 6 rows with hairline separators, zero walls of controls, and no duplicate Help.
 */
import { button, el, writeAttr, writeText } from "./dom";
import {
  buildSelect,
  buildSlider,
  buildSwitch,
  buildThemeControl,
  type SelectControl,
  type SliderControl,
  type SwitchControl,
  type ThemeControl,
} from "./settings-controls";
import type { SaveSlotsView } from "./settings-slots";
import type { SettingsCallbacks, SettingsTabId } from "./settings-types";

export interface SettingsControlBag {
  readonly theme: ThemeControl;
  readonly largeText: SwitchControl;
  readonly highContrast: SwitchControl;
  readonly reducedMotion: SwitchControl;
  readonly musicVol: SliderControl;
  readonly musicTrack: SelectControl;
  readonly sfxVol: SliderControl;
  readonly keyboardVol: SliderControl;
  readonly haptics: SwitchControl;
  readonly easyMode: SwitchControl;
  readonly uncensored: SwitchControl;
  readonly shortcuts: SwitchControl;
}

export interface SettingsPanelsBundle {
  readonly controls: SettingsControlBag;
  readonly panels: ReadonlyMap<SettingsTabId, HTMLDivElement>;
}

function makePanel(id: SettingsTabId, ...children: HTMLElement[]): HTMLDivElement {
  const panel = el("div", "settings-panel");
  panel.id = `set-panel-${id}`;
  panel.setAttribute("role", "tabpanel");
  panel.setAttribute("aria-labelledby", `set-tab-${id}`);
  panel.append(...children);
  return panel;
}

function makeSwitch(
  label: string,
  hint: string,
  onChange: (v: boolean) => void,
  onRefresh: () => void,
  extra?: HTMLElement,
): SwitchControl {
  return buildSwitch(
    label,
    hint,
    (v) => {
      onChange(v);
      onRefresh();
    },
    extra,
  );
}

function createDisplayControls(callbacks: SettingsCallbacks, onRefresh: () => void) {
  return {
    theme: buildThemeControl((theme) => {
      callbacks.onThemeChange(theme);
      onRefresh();
    }),
    largeText: makeSwitch(
      "Large text",
      "Bigger type everywhere",
      callbacks.onLargeTextChange,
      onRefresh,
    ),
    highContrast: makeSwitch(
      "High contrast",
      "Stronger borders and text",
      (v) => {
        callbacks.onHighContrastChange?.(v);
      },
      onRefresh,
    ),
    reducedMotion: makeSwitch(
      "Reduce motion",
      "Calmer transitions; also follows your device",
      callbacks.onReducedMotionChange,
      onRefresh,
    ),
  };
}

const VOLUME_PCT_SCALE = 100;

function syncPercentReadout(slider: SliderControl, pct: number): void {
  const label = `${String(pct)}%`;
  writeText(slider.readout, label);
  writeAttr(slider.input, "aria-valuetext", label);
  writeAttr(slider.readout, "data-zero", pct <= 0 ? "true" : null);
}

function buildPercentSlider(
  id: string,
  label: string,
  onChange: (volume: number) => void,
): SliderControl {
  const base = buildSlider(id, label, onChange);
  syncPercentReadout(base, 0);
  base.input.addEventListener("input", () => {
    syncPercentReadout(base, Number(base.input.value));
  });
  return {
    row: base.row,
    input: base.input,
    readout: base.readout,
    setValue(unitVolume) {
      base.setValue(unitVolume);
      const pct = Math.round(Math.min(1, Math.max(0, unitVolume)) * VOLUME_PCT_SCALE);
      syncPercentReadout(base, pct);
    },
  };
}

function createSoundControls(prefix: string, callbacks: SettingsCallbacks, onRefresh: () => void) {
  return {
    musicVol: buildPercentSlider(`${prefix}-music`, "Music volume", (v) => {
      callbacks.onMusicVolumeChange?.(v);
    }),
    musicTrack: buildSelect(`${prefix}-track`, "Soundtrack", "Ambient focus loop", (id) => {
      callbacks.onMusicTrackChange?.(id);
      onRefresh();
    }),
    sfxVol: buildPercentSlider(`${prefix}-sfx`, "SFX volume", callbacks.onSfxVolumeChange),
    keyboardVol: buildPercentSlider(
      `${prefix}-kbd`,
      "Keyboard clicks",
      callbacks.onKeyboardVolumeChange,
    ),
    haptics: makeSwitch(
      "Haptics",
      "Subtle vibration on supported devices",
      callbacks.onHapticsChange,
      onRefresh,
    ),
  };
}

function decorateShortcutHint(row: HTMLElement): void {
  const hint = row.querySelector<HTMLElement>(".settings-hint");
  if (!hint) return;
  const kbd = (key: string) => el("kbd", "settings-kbd", key);
  hint.replaceChildren(
    kbd("Space"),
    ", ",
    kbd("R"),
    ", ",
    kbd("1–4"),
    ", ",
    kbd("?"),
    " and ",
    kbd(","),
    " hotkeys",
  );
}

function createPlayControls(
  callbacks: SettingsCallbacks,
  onEasyMode: (value: boolean) => void,
  onRefresh: () => void,
  onOpenShortcuts: () => void,
) {
  const shortcutsLink = button("settings-link", "See all shortcuts");
  shortcutsLink.addEventListener("click", onOpenShortcuts);
  const shortcuts = makeSwitch(
    "Keyboard shortcuts",
    "Space, R, 1–4, ? and the comma key",
    (v) => {
      callbacks.onKeyboardShortcutsChange?.(v);
    },
    onRefresh,
    shortcutsLink,
  );
  decorateShortcutHint(shortcuts.row);
  return {
    easyMode: buildSwitch(
      "Easy mode",
      "Highlight likely root-cause lines in incidents",
      onEasyMode,
    ),
    uncensored: makeSwitch(
      "Uncensored chat",
      "Show unmasked profanity in Squawk",
      callbacks.onUncensoredChange,
      onRefresh,
    ),
    shortcuts,
  };
}

function buildSavesPanel(
  slots: SaveSlotsView,
  status: HTMLParagraphElement,
  onExportLog: () => void,
): HTMLDivElement {
  const diagRow = el("div", "settings-diag-row");
  const exportBtn = button("btn btn-sm", "Export playtest log");
  exportBtn.addEventListener("click", onExportLog);
  diagRow.append(el("span", "settings-lbl", "Playtest log"), exportBtn);
  return makePanel(
    "saves",
    el("h3", "set-subhead", "Save slots"),
    slots.element,
    el("h3", "set-subhead", "Diagnostics"),
    diagRow,
    status,
  );
}

/** Builds all 4 Settings tabpanels (`display`, `sound`, `play`, `saves`). */
export function buildSettingsPanels(args: {
  readonly prefix: string;
  readonly callbacks: SettingsCallbacks;
  readonly slots: SaveSlotsView;
  readonly status: HTMLParagraphElement;
  readonly onEasyMode: (value: boolean) => void;
  readonly onRefresh: () => void;
  readonly onOpenShortcuts: () => void;
  readonly onExportLog: () => void;
}): SettingsPanelsBundle {
  const c: SettingsControlBag = {
    ...createDisplayControls(args.callbacks, args.onRefresh),
    ...createSoundControls(args.prefix, args.callbacks, args.onRefresh),
    ...createPlayControls(args.callbacks, args.onEasyMode, args.onRefresh, args.onOpenShortcuts),
  };
  const panels = new Map<SettingsTabId, HTMLDivElement>([
    [
      "display",
      makePanel("display", c.theme.row, c.largeText.row, c.highContrast.row, c.reducedMotion.row),
    ],
    [
      "sound",
      makePanel(
        "sound",
        el("h3", "set-subhead", "Music"),
        c.musicVol.row,
        c.musicTrack.row,
        el("h3", "set-subhead", "Effects"),
        c.sfxVol.row,
        c.keyboardVol.row,
        c.haptics.row,
      ),
    ],
    ["play", makePanel("play", c.easyMode.row, c.uncensored.row, c.shortcuts.row)],
    ["saves", buildSavesPanel(args.slots, args.status, args.onExportLog)],
  ]);
  return { controls: c, panels };
}
