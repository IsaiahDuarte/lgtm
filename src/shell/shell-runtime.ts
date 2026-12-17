import { err, ok } from "../core/assert";
import type { Result } from "../core/assert";
import type { DomainEvent } from "../core/events";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { createAudioEngine } from "../platform/audio-engine";
import { createBrowserClock } from "../platform/clock";
import type { Clock, FrameHandle } from "../platform/clock";
import { createHaptics } from "../platform/haptics";
import type { Haptics } from "../platform/haptics";
import { createPlaytestLog } from "../platform/playtest-log";
import type { PlaytestLog } from "../platform/playtest-log";
import { createStorageAdapter, normalizePreferences } from "../platform/storage";
import type {
  DevicePreferences,
  SaveSlotId,
  StorageAdapter,
  StorageError,
} from "../platform/storage";
import { APP_TARGET } from "../platform/target";
import { DEFAULT_DEBUG_PARAMS } from "./debug-params";
import type { DebugParams } from "./debug-params";
import type { OfflineCatchUpSummary } from "./offline";
import { createReplayRecorder } from "./replay";
import type { ReplayRecorder } from "./replay";
import { loadSlotForShell } from "./shell-boot";
import type { LoadedSlotResult } from "./shell-boot";
import {
  applyPreferencesToPlatform,
  createDebugMetrics,
  dispatchEventEffects,
} from "./shell-effects";
import type { DebugMetricsTracker } from "./shell-effects";
import {
  DEFAULT_APP_VERSION,
  DEFAULT_AUTOSAVE_INTERVAL_MS,
  DEFAULT_SEED,
  FIXED_DT_SEC,
} from "./shell-types";
import type {
  CorruptSaveNotice,
  FrameListener,
  GameShellOptions,
  ShellAudioEngine,
  SoundDispatcher,
  StorageErrorNotice,
} from "./shell-types";

/** Internal mutable runtime bag shared between game-loop.ts and slot/storage operations. */
export interface ShellRuntime {
  readonly clock: Clock;
  readonly storage: StorageAdapter;
  readonly haptics: Haptics;
  readonly audioEngine: ShellAudioEngine;
  readonly playtestLog: PlaytestLog;
  readonly soundDispatcher: SoundDispatcher | undefined;
  readonly debugParams: DebugParams;
  readonly defaultSeed: number;
  readonly autosaveIntervalMs: number;
  readonly appVersion: string;
  readonly appTarget: string;
  readonly onCorruptSave: ((notice: CorruptSaveNotice) => void) | undefined;
  readonly onStorageError: ((notice: StorageErrorNotice) => void) | undefined;
  readonly onOfflineCatchUp:
    ((summary: OfflineCatchUpSummary, events: readonly DomainEvent[]) => void) | undefined;
  readonly listeners: Set<FrameListener>;
  readonly metrics: DebugMetricsTracker;
  readonly replayRecorder: ReplayRecorder;
  preferences: DevicePreferences;
  activeSlot: SaveSlotId;
  state: GameState;
  offlineSummary: OfflineCatchUpSummary | null;
  corruptSaveNotice: CorruptSaveNotice | null;
  dirty: boolean;
  saveLockedForCorruptSlot: boolean;
  audioUnlocked: boolean;
  running: boolean;
  destroyed: boolean;
  frameHandle: FrameHandle | null;
  lastFrameMs: number | null;
  accumulatorSec: number;
  lastSaveMs: number;
  detachLifecycle: () => void;
}

/** Computes interpolation alpha in [0, 1] from remaining sub-tick accumulator time. */
export function currentAlpha(rt: ShellRuntime): number {
  return Math.min(1, Math.max(0, rt.accumulatorSec / FIXED_DT_SEC));
}

/** Invokes every subscribed frame listener with the current state, events, and alpha. */
export function notifyListeners(rt: ShellRuntime, events: readonly DomainEvent[]): void {
  const alpha = currentAlpha(rt);
  for (const listener of [...rt.listeners]) {
    listener(rt.state, events, alpha);
  }
}

/** Dispatches playtest log, haptic, and post-unlock sound side effects for domain events. */
export function runEffectDispatch(rt: ShellRuntime, events: readonly DomainEvent[]): void {
  dispatchEventEffects(events, rt.state, {
    haptics: rt.haptics,
    playtestLog: rt.playtestLog,
    soundDispatcher: rt.soundDispatcher,
    audioUnlocked: rt.audioUnlocked,
    nowMs: rt.clock.nowMs(),
  });
}

/** Persists dirty state to the active slot unless locked to protect a corrupt save. */
export function flushDirtySave(rt: ShellRuntime): Result<void, StorageError> {
  if (!rt.dirty || rt.saveLockedForCorruptSlot) {
    return ok(undefined);
  }
  const nowMs = rt.clock.nowMs();
  const writeRes = rt.storage.writeSlot(rt.activeSlot, rt.state, nowMs);
  rt.lastSaveMs = nowMs;
  if (!writeRes.ok) {
    rt.onStorageError?.({ slot: rt.activeSlot, error: writeRes.error });
    return writeRes;
  }
  rt.dirty = false;
  rt.playtestLog.syncActivityTime(rt.state.stats.activeTimeSec, rt.state.stats.deadTimeSec);
  return ok(undefined);
}

/** Installs a loaded slot result into runtime state and fires boot/switch callbacks. */
export function applyLoadedSlot(rt: ShellRuntime, loaded: LoadedSlotResult, notify: boolean): void {
  rt.state = loaded.state;
  rt.offlineSummary = loaded.offlineSummary;
  rt.corruptSaveNotice = loaded.corruptNotice;
  rt.dirty = loaded.dirty;
  rt.saveLockedForCorruptSlot = loaded.saveLockedForCorruptSlot;
  rt.accumulatorSec = 0;
  rt.lastSaveMs = rt.clock.nowMs();
  rt.metrics.reset();
  rt.replayRecorder.reset(loaded.state.rng.seed, loaded.state.clock.tickCount);

  if (loaded.corruptNotice !== null) {
    rt.onCorruptSave?.(loaded.corruptNotice);
  } else if (loaded.storageError !== null) {
    rt.onStorageError?.({ slot: rt.activeSlot, error: loaded.storageError });
  }
  if (loaded.offlineSummary !== null) {
    rt.playtestLog.recordDomainEvents(loaded.events, rt.state, rt.clock.nowMs());
    rt.onOfflineCatchUp?.(loaded.offlineSummary, loaded.events);
  }
  if (notify) notifyListeners(rt, loaded.events);
}

/** Merges, normalizes, persists, and applies device preferences to haptics and audio. */
export function updatePrefs(
  rt: ShellRuntime,
  patch: Partial<DevicePreferences>,
): Result<DevicePreferences, StorageError> {
  const merged = normalizePreferences({ ...rt.preferences, ...patch });
  const saved = rt.storage.writePreferences(merged);
  rt.preferences = saved.ok ? saved.value : merged;
  applyPreferencesToPlatform(rt.preferences, rt.haptics, rt.audioEngine);
  if (!saved.ok) {
    rt.onStorageError?.({ slot: rt.activeSlot, error: saved.error });
  }
  return saved;
}

/** Flushes the current slot, switches activeSlot in preferences, and loads the target slot. */
export function switchActiveSlot(
  rt: ShellRuntime,
  slot: SaveSlotId,
): Result<GameState, StorageError> {
  flushDirtySave(rt);
  rt.activeSlot = slot;
  updatePrefs(rt, { activeSlot: slot });
  const loaded = loadSlotForShell(
    slot,
    rt.storage,
    rt.clock.nowMs(),
    rt.defaultSeed,
    rt.debugParams,
    false,
  );
  applyLoadedSlot(rt, loaded, true);
  return loaded.storageError !== null ? err(loaded.storageError) : ok(rt.state);
}

/** Resets a save slot to a fresh seeded GameState and activates it if currently selected. */
export function resetTargetSlot(
  rt: ShellRuntime,
  slot: SaveSlotId,
  seed?: number,
): Result<GameState, StorageError> {
  const nextState = createInitialState(seed ?? rt.defaultSeed);
  const nowMs = rt.clock.nowMs();
  const writeRes = rt.storage.writeSlot(slot, nextState, nowMs);
  if (!writeRes.ok) {
    rt.onStorageError?.({ slot, error: writeRes.error });
    return writeRes;
  }
  if (slot === rt.activeSlot) {
    rt.state = nextState;
    rt.offlineSummary = null;
    rt.corruptSaveNotice = null;
    rt.dirty = false;
    rt.saveLockedForCorruptSlot = false;
    rt.accumulatorSec = 0;
    rt.lastSaveMs = nowMs;
    rt.metrics.reset();
    rt.replayRecorder.reset(nextState.rng.seed, nextState.clock.tickCount);
    notifyListeners(rt, []);
  }
  return ok(nextState);
}

/** Validates and imports a raw JSON save payload into the currently active slot. */
export function importSlotJson(rt: ShellRuntime, rawJson: string): Result<GameState, StorageError> {
  const imported = rt.storage.importSlotJson(rt.activeSlot, rawJson);
  if (!imported.ok) {
    rt.onStorageError?.({ slot: rt.activeSlot, error: imported.error });
    return imported;
  }
  rt.state = imported.value.state;
  rt.offlineSummary = null;
  rt.corruptSaveNotice = null;
  rt.dirty = false;
  rt.saveLockedForCorruptSlot = false;
  rt.accumulatorSec = 0;
  rt.lastSaveMs = rt.clock.nowMs();
  rt.metrics.reset();
  rt.replayRecorder.reset(rt.state.rng.seed, rt.state.clock.tickCount);
  notifyListeners(rt, []);
  return ok(rt.state);
}

function resolvePlatformAdapters(options: GameShellOptions) {
  const clock = options.clock ?? createBrowserClock();
  const storage = options.storage ?? createStorageAdapter({ nowMs: () => clock.nowMs() });
  const haptics = options.haptics ?? createHaptics();
  const audioEngine = options.audioEngine ?? createAudioEngine();
  const playtestLog = options.playtestLog ?? createPlaytestLog();
  const preferences = storage.readPreferences();
  applyPreferencesToPlatform(preferences, haptics, audioEngine);
  return { clock, storage, haptics, audioEngine, playtestLog, preferences };
}

/** Constructs the ShellRuntime with injected or default browser platform adapters. */
export function buildShellRuntime(options: GameShellOptions): ShellRuntime {
  const platform = resolvePlatformAdapters(options);
  const debugParams = options.debugParams ?? DEFAULT_DEBUG_PARAMS;
  const defaultSeed = options.defaultSeed ?? DEFAULT_SEED;
  const initial = createInitialState(debugParams.seed ?? defaultSeed);
  return {
    ...platform,
    soundDispatcher: options.soundDispatcher,
    debugParams,
    defaultSeed,
    autosaveIntervalMs: Math.max(100, options.autosaveIntervalMs ?? DEFAULT_AUTOSAVE_INTERVAL_MS),
    appVersion: options.appVersion ?? DEFAULT_APP_VERSION,
    appTarget: options.appTarget ?? APP_TARGET,
    onCorruptSave: options.onCorruptSave,
    onStorageError: options.onStorageError,
    onOfflineCatchUp: options.onOfflineCatchUp,
    listeners: new Set(),
    metrics: createDebugMetrics(),
    replayRecorder: createReplayRecorder(initial.rng.seed, FIXED_DT_SEC),
    activeSlot: platform.preferences.activeSlot,
    state: initial,
    offlineSummary: null,
    corruptSaveNotice: null,
    dirty: false,
    saveLockedForCorruptSlot: false,
    audioUnlocked: false,
    running: false,
    destroyed: false,
    frameHandle: null,
    lastFrameMs: null,
    accumulatorSec: 0,
    lastSaveMs: platform.clock.nowMs(),
    detachLifecycle: () => {
      // Bound during createGameShell().
    },
  };
}
