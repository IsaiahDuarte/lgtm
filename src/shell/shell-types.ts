import type { Result } from "../core/assert";
import type { Command } from "../core/commands";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import type { StepResult } from "../core/step-result";
import type { AudioEngine } from "../platform/audio-engine";
import type { Clock } from "../platform/clock";
import type { Haptics } from "../platform/haptics";
import type { PlaytestLog } from "../platform/playtest-log";
import type {
  DevicePreferences,
  SaveSlotId,
  SlotListItem,
  StorageAdapter,
  StorageError,
} from "../platform/storage";
import type { DebugParams } from "./debug-params";
import type { OfflineCatchUpSummary } from "./offline";
import type { ReplayLog } from "./replay";

/** Fixed simulation tick interval (10 Hz per engineering.md §2). */
export const FIXED_DT_SEC = 0.1;

/** Maximum frame delta accumulated per rAF callback to prevent background-tab spirals. */
export const MAX_FRAME_DELTA_SEC = 0.25;

/** Default interval between periodic dirty-state autosaves in milliseconds. */
export const DEFAULT_AUTOSAVE_INTERVAL_MS = 5_000;

/** Default initial PRNG seed when starting a new slot without ?seed=S. */
export const DEFAULT_SEED = 2026;

/** Default application version string included in playtest log exports. */
export const DEFAULT_APP_VERSION = "0.1.0";

/** Maximum recent DomainEvents retained in getDebugSnapshot(). */
export const MAX_RECENT_EVENTS = 50;

/** Number of recent step() timings averaged in getDebugSnapshot().avgStepMs. */
export const STEP_TIMING_WINDOW = 60;

/** Structural audio engine subset required by the shell (compatible with browser and test engines). */
export type ShellAudioEngine = Pick<
  AudioEngine,
  "unlock" | "setVolumes" | "getVolumes" | "setMuted" | "isMuted" | "dispose"
>;

/** Optional callback wired by main.ts to play procedural sound patches for domain events. */
export type SoundDispatcher = (event: DomainEvent, state: GameState) => void;

/** Subscriber invoked on each animation frame and immediately after command dispatch. */
export type FrameListener = (
  state: GameState,
  events: readonly DomainEvent[],
  alpha: number,
) => void;

/** Surfaced when a save slot fails validation so UI can offer recovery instead of silently wiping. */
export interface CorruptSaveNotice {
  readonly kind: "corrupt_save";
  readonly slot: SaveSlotId;
  readonly backupKey: string | null;
  readonly message: string;
}

/** Surfaced when a storage read or write fails at the platform boundary. */
export interface StorageErrorNotice {
  readonly slot: SaveSlotId;
  readonly error: StorageError;
}

/** Injectable page lifecycle hook source for pagehide and visibilitychange autosave flushing. */
export interface LifecycleTarget {
  addPageHideListener(handler: () => void): () => void;
  addVisibilityHiddenListener(handler: () => void): () => void;
}

/** Live simulation and performance metrics exposed to the dev-only ?debug=1 overlay. */
export interface DebugSnapshot {
  readonly tickCount: number;
  readonly elapsedSec: number;
  readonly avgStepMs: number;
  readonly deadTimePct: number;
  readonly rngSeed: number;
  readonly rngCounter: number;
  readonly speedMultiplier: number;
  readonly activeSlot: SaveSlotId;
  readonly dirty: boolean;
  readonly audioUnlocked: boolean;
  readonly recentEvents: readonly DomainEvent[];
}

/** Injected dependencies and lifecycle callbacks for createGameShell(). */
export interface GameShellOptions {
  readonly clock?: Clock;
  readonly storage?: StorageAdapter;
  readonly haptics?: Haptics;
  readonly audioEngine?: ShellAudioEngine;
  readonly playtestLog?: PlaytestLog;
  readonly soundDispatcher?: SoundDispatcher;
  readonly debugParams?: DebugParams;
  readonly defaultSeed?: number;
  readonly autosaveIntervalMs?: number;
  readonly appVersion?: string;
  readonly appTarget?: string;
  readonly lifecycleTarget?: LifecycleTarget | null;
  readonly autoStart?: boolean;
  readonly onCorruptSave?: (notice: CorruptSaveNotice) => void;
  readonly onStorageError?: (notice: StorageErrorNotice) => void;
  readonly onOfflineCatchUp?: (
    summary: OfflineCatchUpSummary,
    events: readonly DomainEvent[],
  ) => void;
}

/** Public imperative shell controller owned by src/main.ts and consumed by render/ui adapters. */
export interface GameShell {
  start(): void;
  stop(): void;
  destroy(): void;
  subscribe(listener: FrameListener): () => void;
  dispatch(command: Command): StepResult;
  flushSave(): Result<void, StorageError>;
  switchSlot(slot: SaveSlotId): Result<GameState, StorageError>;
  resetSlot(slot: SaveSlotId, seed?: number): Result<GameState, StorageError>;
  exportActiveSlot(): string;
  importIntoActiveSlot(rawJson: string): Result<GameState, StorageError>;
  listSlots(): readonly SlotListItem[];
  updatePreferences(patch: Partial<DevicePreferences>): Result<DevicePreferences, StorageError>;
  getPreferences(): DevicePreferences;
  exportPlaytestLog(): string;
  getState(): GameState;
  getActiveSlot(): SaveSlotId;
  getOfflineSummary(): OfflineCatchUpSummary | null;
  getCorruptSaveNotice(): CorruptSaveNotice | null;
  getReplayLog(): ReplayLog;
  getDebugSnapshot(): DebugSnapshot;
}
