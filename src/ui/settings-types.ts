import type { SelectOption } from "./settings-controls";
import type { SaveSlotCallbacks, SaveSlotIndex, SaveSlotSummary } from "./settings-slots";
import type { UiView } from "./view";

export type { SaveSlotIndex, SaveSlotSummary };

export type SettingsTabId = "display" | "sound" | "play" | "saves";

/** Device + presentation settings snapshot read by the Settings modal. */
export interface SettingsSnapshot {
  readonly theme: "dark" | "light";
  readonly uncensoredChat: boolean;
  readonly reducedMotion: boolean;
  readonly largeText: boolean;
  readonly highContrast?: boolean;
  readonly keyboardVolume: number;
  readonly sfxVolume: number;
  readonly musicVolume?: number;
  readonly musicTrack?: string;
  readonly musicTrackOptions?: readonly SelectOption[];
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
  readonly onMusicVolumeChange?: ((volume: number) => void) | undefined;
  readonly onMusicTrackChange?: ((trackId: string) => void) | undefined;
  readonly onHapticsChange: (enabled: boolean) => void;
  readonly onKeyboardShortcutsChange?: ((enabled: boolean) => void) | undefined;
  readonly onExportPlaytestLog: () => void;
  readonly onOpenHelp?: ((opener: HTMLElement | null) => void) | undefined;
  readonly onOpenShortcuts?: ((opener: HTMLElement | null) => void) | undefined;
  readonly onAnnounce?: ((text: string) => void) | undefined;
}

/** Settings modal lifecycle view. */
export interface SettingsModalView extends UiView {
  open(opener?: HTMLElement | null, tab?: SettingsTabId): void;
  close(): void;
  refresh(): void;
  setHelpOpener(onOpenHelp: (opener: HTMLElement | null) => void): void;
}
