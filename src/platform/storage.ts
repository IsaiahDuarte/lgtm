import { err, ok } from "../core/assert";
import type { Result } from "../core/assert";
import type { ActNumber, CareerLevel } from "../core/domain-types";
import { parseSave, serializeSave } from "../core/save/save-codec";
import type { SaveEnvelope, SaveParseError } from "../core/save/save-codec";
import type { GameState } from "../core/state";
import type { Dollars } from "../core/units";

/** Valid save slot numbers (3 slots from V1 per spec-v1.md §7). */
export type SaveSlotId = 1 | 2 | 3;

/** Ordered list of all save slot identifiers. */
export const SAVE_SLOT_IDS: readonly SaveSlotId[] = [1, 2, 3];

/** Minimal Web Storage subset injected for pure testing and safe browser/Capacitor access. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Device and presentation preferences stored separately from portable GameState. */
export interface DevicePreferences {
  readonly theme: "dark" | "light";
  readonly textScale: "normal" | "large";
  readonly reducedMotion: boolean;
  readonly uncensoredChat: boolean;
  readonly keyboardVolume: number;
  readonly sfxVolume: number;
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
  haptics: true,
  keyboardShortcuts: true,
  activeSlot: 1,
};

/** Metadata preview displayed in the save-slot picker. */
export interface SlotSummary {
  readonly savedAt: number;
  readonly act: ActNumber;
  readonly careerLevel: CareerLevel;
  readonly dollars: Dollars;
  readonly ticketsShipped: number;
}

/** Per-slot listing state returned by listSlots(). */
export type SlotListItem =
  | { readonly slot: SaveSlotId; readonly status: "empty" }
  | { readonly slot: SaveSlotId; readonly status: "ok"; readonly summary: SlotSummary }
  | { readonly slot: SaveSlotId; readonly status: "corrupt"; readonly error: SaveParseError }
  | { readonly slot: SaveSlotId; readonly status: "unreadable"; readonly message: string };

/** Typed failure returned by storage operations. */
export type StorageError =
  | {
      readonly kind: "storage_unavailable" | "quota_exceeded" | "security_error" | "io_error";
      readonly message: string;
    }
  | {
      readonly kind: "corrupt_save";
      readonly parseError: SaveParseError;
      readonly backupKey: string | null;
      readonly message: string;
    };

/** Injectable storage adapter exposing 3 save slots, export/import, and device preferences. */
export interface StorageAdapter {
  readSlot(slot: SaveSlotId): Result<SaveEnvelope | null, StorageError>;
  writeSlot(slot: SaveSlotId, state: GameState, savedAtMs: number): Result<void, StorageError>;
  deleteSlot(slot: SaveSlotId): Result<void, StorageError>;
  listSlots(): readonly SlotListItem[];
  exportSlotJson(state: GameState, savedAtMs: number): string;
  importSlotJson(slot: SaveSlotId, rawJson: string): Result<SaveEnvelope, StorageError>;
  readPreferences(): DevicePreferences;
  writePreferences(prefs: DevicePreferences): Result<DevicePreferences, StorageError>;
}

/** Options for creating a StorageAdapter instance. */
export interface StorageAdapterOptions {
  readonly storage?: StorageLike | null;
  readonly nowMs?: () => number;
}

const PREFS_KEY = "lgtm:prefs:v1";
const slotKey = (slot: SaveSlotId): string => `lgtm:save:slot-${String(slot)}`;
const backupSlotKey = (slot: SaveSlotId, ts: number): string =>
  `lgtm:backup:slot-${String(slot)}:${String(Math.trunc(ts))}`;

function classifyIoError(error: unknown): StorageError {
  if (error instanceof Error) {
    if (error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED") {
      return { kind: "quota_exceeded", message: error.message };
    }
    if (error.name === "SecurityError") return { kind: "security_error", message: error.message };
    return { kind: "io_error", message: error.message };
  }
  return { kind: "io_error", message: String(error) };
}

function resolveBrowserStorage(): StorageLike | null {
  try {
    if (typeof globalThis === "undefined" || !("localStorage" in globalThis)) return null;
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

function runStorageOp<T>(
  storage: StorageLike | null,
  op: (s: StorageLike) => T,
): Result<T, StorageError> {
  if (storage === null) {
    return err({ kind: "storage_unavailable", message: "Storage backend is unavailable" });
  }
  try {
    return ok(op(storage));
  } catch (error) {
    return err(classifyIoError(error));
  }
}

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

/** Serializes a save slot into an exportable JSON string. */
export function exportSlotJson(state: GameState, savedAtMs: number): string {
  return serializeSave(state, savedAtMs);
}

function readSlotFrom(
  backend: StorageLike | null,
  slot: SaveSlotId,
  nowMs: () => number,
): Result<SaveEnvelope | null, StorageError> {
  const raw = runStorageOp(backend, (s) => s.getItem(slotKey(slot)));
  if (!raw.ok) return raw;
  if (raw.value === null) return ok(null);
  const parsed = parseSave(raw.value);
  if (parsed.ok) return parsed;
  const candidateBackup = backupSlotKey(slot, nowMs());
  const rawText = raw.value;
  const backupWrite = runStorageOp(backend, (s) => {
    s.setItem(candidateBackup, rawText);
  });
  return err({
    kind: "corrupt_save",
    parseError: parsed.error,
    backupKey: backupWrite.ok ? candidateBackup : null,
    message: parsed.error.message,
  });
}

function writeSlotTo(
  backend: StorageLike | null,
  slot: SaveSlotId,
  state: GameState,
  savedAtMs: number,
): Result<void, StorageError> {
  const payload = serializeSave(state, savedAtMs);
  return runStorageOp(backend, (s) => {
    s.setItem(slotKey(slot), payload);
  });
}

function importSlotJsonTo(
  backend: StorageLike | null,
  slot: SaveSlotId,
  rawJson: string,
): Result<SaveEnvelope, StorageError> {
  const parsed = parseSave(rawJson);
  if (!parsed.ok) {
    return err({
      kind: "corrupt_save",
      parseError: parsed.error,
      backupKey: null,
      message: parsed.error.message,
    });
  }
  const written = writeSlotTo(backend, slot, parsed.value.state, parsed.value.savedAt);
  if (!written.ok) return written;
  return parsed;
}

function inspectSlot(backend: StorageLike | null, slot: SaveSlotId): SlotListItem {
  const raw = runStorageOp(backend, (s) => s.getItem(slotKey(slot)));
  if (!raw.ok) return { slot, status: "unreadable", message: raw.error.message };
  if (raw.value === null) return { slot, status: "empty" };
  const parsed = parseSave(raw.value);
  if (!parsed.ok) return { slot, status: "corrupt", error: parsed.error };
  const { savedAt, state } = parsed.value;
  return {
    slot,
    status: "ok",
    summary: {
      savedAt,
      act: state.clock.act,
      careerLevel: state.clock.careerLevel,
      dollars: state.currencies.dollars,
      ticketsShipped: state.stats.ticketsShipped,
    },
  };
}

function readPreferencesFrom(backend: StorageLike | null): DevicePreferences {
  const raw = runStorageOp(backend, (s) => s.getItem(PREFS_KEY));
  if (!raw.ok || raw.value === null) return { ...DEFAULT_DEVICE_PREFERENCES };
  try {
    return normalizePreferences(JSON.parse(raw.value));
  } catch {
    return { ...DEFAULT_DEVICE_PREFERENCES };
  }
}

function writePreferencesTo(
  backend: StorageLike | null,
  prefs: DevicePreferences,
): Result<DevicePreferences, StorageError> {
  const normalized = normalizePreferences(prefs);
  const payload = JSON.stringify(normalized);
  const saved = runStorageOp(backend, (s) => {
    s.setItem(PREFS_KEY, payload);
  });
  return saved.ok ? ok(normalized) : saved;
}

/** Creates an in-memory StorageLike backend for deterministic unit tests and fallback use. */
export function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

/** Creates a StorageAdapter backed by localStorage (or an injected StorageLike). */
export function createStorageAdapter(options: StorageAdapterOptions = {}): StorageAdapter {
  const backend = options.storage !== undefined ? options.storage : resolveBrowserStorage();
  const nowMs = options.nowMs ?? (() => Date.now());
  return {
    readSlot: (slot) => readSlotFrom(backend, slot, nowMs),
    writeSlot: (slot, state, savedAtMs) => writeSlotTo(backend, slot, state, savedAtMs),
    deleteSlot: (slot) =>
      runStorageOp(backend, (s) => {
        s.removeItem(slotKey(slot));
      }),
    listSlots: () => SAVE_SLOT_IDS.map((slot) => inspectSlot(backend, slot)),
    exportSlotJson,
    importSlotJson: (slot, rawJson) => importSlotJsonTo(backend, slot, rawJson),
    readPreferences: () => readPreferencesFrom(backend),
    writePreferences: (prefs) => writePreferencesTo(backend, prefs),
  };
}
