/**
 * Document presentation prefs for the composition root: mirrors device prefs onto `<html>` hooks
 * and owns the device-local High contrast toggle (`data-contrast="more"`).
 */
import type { AudioEngine } from "./platform/audio-engine";
import { isMusicTrackPref } from "./platform/audio-music-types";
import type { MusicEngine } from "./platform/audio-music-types";
import type { DevicePreferences } from "./platform/storage";
import type { GameShell } from "./shell/game-loop";
import { applyDocumentPrefs } from "./ui/document-prefs";
import type { SettingsCallbacks } from "./ui/settings-modal";

/** Own device-local key: High contrast is a presentation pref outside the save/prefs schema. */
const CONTRAST_KEY = "lgtm:prefs:contrast";

/** Reads the persisted High contrast toggle (false when storage is unavailable). */
export function readHighContrast(): boolean {
  try {
    return window.localStorage.getItem(CONTRAST_KEY) === "more";
  } catch {
    return false;
  }
}

function writeHighContrast(enabled: boolean): void {
  try {
    if (enabled) window.localStorage.setItem(CONTRAST_KEY, "more");
    else window.localStorage.removeItem(CONTRAST_KEY);
  } catch {
    // Private mode / blocked storage: the toggle still applies for this session.
  }
}

/** Applies device theme, text scale, reduced-motion and contrast attributes on `<html>`. */
export function syncDocumentPrefs(
  prefs: DevicePreferences,
  highContrast = readHighContrast(),
): void {
  applyDocumentPrefs({
    theme: prefs.theme,
    largeText: prefs.textScale === "large",
    reducedMotion: prefs.reducedMotion,
    keyboardShortcuts: prefs.keyboardShortcuts,
    highContrast,
  });
}

/** Settings callback: persist High contrast, re-apply the document hooks, re-render. */
export function highContrastCallback(
  shell: GameShell,
  rerender: () => void,
): (enabled: boolean) => void {
  return (enabled) => {
    writeHighContrast(enabled);
    syncDocumentPrefs(shell.getPreferences(), enabled);
    rerender();
  };
}

/** Persists a DevicePreferences patch, updates document hooks, SFX & music engines, and rerenders. */
export function createPrefApplier(
  shell: GameShell,
  audio: AudioEngine,
  music: MusicEngine,
  rerender: () => void,
): (patch: Partial<DevicePreferences>) => void {
  return (patch) => {
    shell.updatePreferences(patch);
    const next = shell.getPreferences();
    syncDocumentPrefs(next);
    audio.setVolumes({ keyboardVolume: next.keyboardVolume, sfxVolume: next.sfxVolume });
    music.setVolume(next.musicVolume);
    music.setTrack(next.musicTrack);
    rerender();
  };
}

/** Wires Music volume and soundtrack picker callbacks for the Settings modal. */
export function buildMusicCallbacks(
  music: MusicEngine,
  apply: (patch: Partial<DevicePreferences>) => void,
): Pick<SettingsCallbacks, "onMusicVolumeChange" | "onMusicTrackChange"> {
  return {
    onMusicVolumeChange: (volume) => {
      music.unlock();
      apply({ musicVolume: volume });
    },
    onMusicTrackChange: (trackId) => {
      if (!isMusicTrackPref(trackId)) return;
      music.unlock();
      apply({ musicTrack: trackId });
    },
  };
}
