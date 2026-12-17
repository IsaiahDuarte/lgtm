import type { DomainEvent } from "../core/events";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import type { SaveSlotId, StorageAdapter, StorageError } from "../platform/storage";
import type { DebugParams } from "./debug-params";
import { createDevActState } from "./dev-act";
import { computeOfflineCatchUp } from "./offline";
import type { OfflineCatchUpSummary } from "./offline";
import type { CorruptSaveNotice } from "./shell-types";

/** Structured result of loading (or initializing) a save slot during boot or slot switch. */
export interface LoadedSlotResult {
  readonly state: GameState;
  readonly events: readonly DomainEvent[];
  readonly offlineSummary: OfflineCatchUpSummary | null;
  readonly corruptNotice: CorruptSaveNotice | null;
  readonly storageError: StorageError | null;
  readonly dirty: boolean;
  readonly saveLockedForCorruptSlot: boolean;
}

function freshSlotResult(
  seed: number,
  corruptNotice: CorruptSaveNotice | null,
  storageError: StorageError | null,
  saveLockedForCorruptSlot: boolean,
  state: GameState = createInitialState(seed),
): LoadedSlotResult {
  return {
    state,
    events: [],
    offlineSummary: null,
    corruptNotice,
    storageError,
    dirty: false,
    saveLockedForCorruptSlot,
  };
}

function emptyOrCorrupt(
  slot: SaveSlotId,
  readRes: ReturnType<StorageAdapter["readSlot"]>,
  freshSeed: number,
): LoadedSlotResult {
  if (!readRes.ok) {
    if (readRes.error.kind === "corrupt_save") {
      const notice: CorruptSaveNotice = {
        kind: "corrupt_save",
        slot,
        backupKey: readRes.error.backupKey,
        message: readRes.error.message,
      };
      return freshSlotResult(freshSeed, notice, readRes.error, true);
    }
    return freshSlotResult(freshSeed, null, readRes.error, false);
  }

  return freshSlotResult(freshSeed, null, null, false);
}

/**
 * Loads a save slot from storage, applying offline catch-up if savedAt is > 30 s old.
 * Never overwrites corrupt saves: returns a CorruptSaveNotice and locks autosave until user action.
 */
export function loadSlotForShell(
  slot: SaveSlotId,
  storage: StorageAdapter,
  nowMs: number,
  defaultSeed: number,
  debugParams: DebugParams,
  allowDebugJump: boolean,
): LoadedSlotResult {
  const freshSeed = debugParams.seed ?? defaultSeed;
  if (allowDebugJump && (debugParams.seed !== null || debugParams.startAct !== null)) {
    return freshSlotResult(
      freshSeed,
      null,
      null,
      false,
      createDevActState(freshSeed, debugParams.startAct ?? 1),
    );
  }

  const readRes = storage.readSlot(slot);
  if (!readRes.ok || readRes.value === null) return emptyOrCorrupt(slot, readRes, freshSeed);

  const elapsedOfflineSec = Math.max(0, (nowMs - readRes.value.savedAt) / 1000);
  const offline = computeOfflineCatchUp(readRes.value.state, elapsedOfflineSec);
  return {
    state: offline.state,
    events: offline.events,
    offlineSummary: offline.summary,
    corruptNotice: null,
    storageError: null,
    dirty: offline.summary !== null,
    saveLockedForCorruptSlot: false,
  };
}
