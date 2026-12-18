/**
 * Device and presentation preferences schema, defaults, and backward-compatible normalization.
 * Stored separately from portable GameState under `lgtm:prefs:v1`.
 */
import { isMusicTrackPref } from "./audio-music-types";
import type { MusicTrackPref } from "./audio-music-types";

/** Valid save slot numbers (3 slots from V1 per spec-v1.md §7). */
export type SaveSlotId = 1 | 2 | 3;

/** Ordered list of all save slot identifiers. */
export const SAVE_SLOT_IDS: readonly SaveSlotId[] = [1, 2, 3];

/** Device and presentation preferences stored separately from portable GameState. */
export interface DevicePreferences {
  readonly theme: "dark" | "light";
  readonly textScale: "normal" | "large";
  readonly reducedMotion: boolean;
  readonly uncensoredChat: boolean;
  readonly keyboardVolume: number;
  readonly sfxVolume: number;
  readonly musicVolume: number;
  readonly musicTrack: MusicTrackPref;
  readonly haptics: boolean;
  readonly keyboardShortcuts: boolean;
  readonly activeSlot: SaveSlotId;
}

/** Default device preferences applied on first launch or missing fields. */
export const DEFAULT_DEVICE_PREFERENCES: DevicePreferences = {
  theme: "dark",
  textScale: "normal",
  reducedMotion: false,
  uncensoredChat: false,
  keyboardVolume: 0.7,
  sfxVolume: 0.8,
  musicVolume: 0.45,
  musicTrack: "auto",
  haptics: true,
  keyboardShortcuts: true,
  activeSlot: 1,
};

function clampUnitInterval(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readBoolPref(raw: Record<string, unknown>, key: string, fallback: boolean): boolean {
  return typeof raw[key] === "boolean" ? raw[key] : fallback;
}

/** Validates and clamps an untrusted preferences object against DevicePreferences defaults. */
export function normalizePreferences(raw: unknown): DevicePreferences {
  if (!isRecord(raw)) return { ...DEFAULT_DEVICE_PREFERENCES };
  const slot = raw["activeSlot"];
  const track = raw["musicTrack"];
  return {
    theme: raw["theme"] === "light" ? "light" : "dark",
    textScale: raw["textScale"] === "large" ? "large" : "normal",
    reducedMotion: readBoolPref(raw, "reducedMotion", DEFAULT_DEVICE_PREFERENCES.reducedMotion),
    uncensoredChat: readBoolPref(raw, "uncensoredChat", DEFAULT_DEVICE_PREFERENCES.uncensoredChat),
    keyboardVolume: clampUnitInterval(
      raw["keyboardVolume"],
      DEFAULT_DEVICE_PREFERENCES.keyboardVolume,
    ),
    sfxVolume: clampUnitInterval(raw["sfxVolume"], DEFAULT_DEVICE_PREFERENCES.sfxVolume),
    musicVolume: clampUnitInterval(raw["musicVolume"], DEFAULT_DEVICE_PREFERENCES.musicVolume),
    musicTrack: isMusicTrackPref(track) ? track : DEFAULT_DEVICE_PREFERENCES.musicTrack,
    haptics: readBoolPref(raw, "haptics", DEFAULT_DEVICE_PREFERENCES.haptics),
    keyboardShortcuts: readBoolPref(
      raw,
      "keyboardShortcuts",
      DEFAULT_DEVICE_PREFERENCES.keyboardShortcuts,
    ),
    activeSlot:
      slot === 1 || slot === 2 || slot === 3 ? slot : DEFAULT_DEVICE_PREFERENCES.activeSlot,
  };
}
