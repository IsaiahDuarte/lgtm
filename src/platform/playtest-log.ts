import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import {
  clampNonNeg,
  emptyPlaytestData,
  hydratePlaytestFromStorage,
  isNewRunTimestamp,
  PLAYTEST_EVENT_KINDS,
  PLAYTEST_LOG_KEY,
  resetPerRunSummary,
  roundSec,
  serializePlaytestData,
} from "./playtest-log-data";
import type {
  MutablePlaytestData,
  PlaytestEntryDetail,
  PlaytestEventKind,
  PlaytestExportMeta,
  PlaytestLogEntry,
  PlaytestLogExport,
  PlaytestSummary,
} from "./playtest-log-data";
import {
  findRecentSessionStartBurstIndex,
  mapDomainEventBatchToPlaytest,
  mergeRapidSessionStart,
} from "./playtest-log-map";
import type { PlaytestEntryPusher } from "./playtest-log-map";
import type { StorageLike } from "./storage";

/** Schema version for exported local playtest telemetry logs. */
export const PLAYTEST_LOG_VERSION = 1;

export { PLAYTEST_EVENT_KINDS };
export type {
  PlaytestEntryDetail,
  PlaytestEventKind,
  PlaytestExportMeta,
  PlaytestLogEntry,
  PlaytestLogExport,
  PlaytestSummary,
};

export interface PlaytestLog {
  record(kind: PlaytestEventKind, tSec: number, wallMs: number, detail?: PlaytestEntryDetail): void;
  recordDomainEvents(events: readonly DomainEvent[], state: GameState, wallMs: number): void;
  syncActivityTime(activeTimeSec: number, deadTimeSec: number): void;
  resetRunSummary(): void;
  getSummary(): PlaytestSummary;
  getEntries(): readonly PlaytestLogEntry[];
  clear(): void;
  exportPlaytestLogJson(meta: PlaytestExportMeta): string;
}

export interface PlaytestLogOptions {
  readonly storage?: StorageLike | null;
  readonly maxEntries?: number;
}

const DEFAULT_MAX_ENTRIES = 2000;

function maybeResetForNewRun(data: MutablePlaytestData, nextTSec: number): boolean {
  if (!isNewRunTimestamp(data.lastRunTSec, nextTSec)) return false;
  resetPerRunSummary(data);
  data.lastRunTSec = nextTSec;
  return true;
}

function tryAbsorbSessionStartBurst(
  data: MutablePlaytestData,
  entry: PlaytestLogEntry,
  wasNewRun: boolean,
): boolean {
  if (wasNewRun || entry.kind !== "session_start") return false;
  const merged = mergeRapidSessionStart(data.entries[data.entries.length - 1], entry);
  if (merged !== null) {
    data.entries[data.entries.length - 1] = merged;
    return true;
  }
  const burstIdx = findRecentSessionStartBurstIndex(data.entries, entry);
  if (burstIdx < 0) return false;
  const prev = data.entries[burstIdx];
  if (prev === undefined) return false;
  const prevCount = typeof prev.detail?.["reloads"] === "number" ? prev.detail["reloads"] : 1;
  data.entries[burstIdx] = {
    ...prev,
    detail: { ...prev.detail, ...entry.detail, reloads: prevCount + 1 },
  };
  return true;
}

function updateSummaryCounters(
  data: MutablePlaytestData,
  kind: PlaytestEventKind,
  safeTSec: number,
): void {
  const { summary } = data;
  if (kind === "swipe_lgtm") {
    summary.swipeCount += 1;
    summary.lifetimeSwipeCount += 1;
  }
  if (kind === "review_catch" || kind === "review_clean") {
    summary.reviewCount += 1;
    summary.lifetimeReviewCount += 1;
  }
  if (kind === "first_buy" && summary.firstBuySec === null) summary.firstBuySec = safeTSec;
  if (kind === "first_ship" && summary.firstShipSec === null) summary.firstShipSec = safeTSec;
}

function appendEntry(
  data: MutablePlaytestData,
  maxEntries: number,
  kind: PlaytestEventKind,
  tSec: number,
  wallMs: number,
  detail?: PlaytestEntryDetail,
): void {
  const safeTSec = roundSec(tSec);
  const wasNewRun = maybeResetForNewRun(data, safeTSec);
  const entry: PlaytestLogEntry = {
    tSec: safeTSec,
    wallMs: Math.trunc(clampNonNeg(wallMs)),
    kind,
    ...(detail !== undefined ? { detail } : {}),
  };
  if (tryAbsorbSessionStartBurst(data, entry, wasNewRun)) {
    data.lastRunTSec = safeTSec;
    return;
  }
  data.entries.push(entry);
  if (data.entries.length > maxEntries) data.entries.splice(0, data.entries.length - maxEntries);
  data.lastRunTSec = safeTSec;
  updateSummaryCounters(data, kind, safeTSec);
}

function recordBatch(
  events: readonly DomainEvent[],
  state: GameState,
  wallMs: number,
  data: MutablePlaytestData,
  maxEntries: number,
): boolean {
  const safeTSec = roundSec(state.clock.elapsedSec);
  maybeResetForNewRun(data, safeTSec);
  data.summary.activeTimeSec = roundSec(state.stats.activeTimeSec);
  data.summary.deadTimeSec = roundSec(state.stats.deadTimeSec);
  const push: PlaytestEntryPusher = (kind, detail) => {
    appendEntry(data, maxEntries, kind, state.clock.elapsedSec, wallMs, detail);
  };
  const flags = {
    get firstBuySec() {
      return data.summary.firstBuySec;
    },
    get firstShipSec() {
      return data.summary.firstShipSec;
    },
    get peakCombo() {
      return data.peakCombo;
    },
    set peakCombo(value: number) {
      data.peakCombo = value;
    },
    getHunkReviewedLines: (hunkId: string) => data.hunkReviewedLines.get(hunkId) ?? 0,
    setHunkReviewedLines: (hunkId: string, reviewedLines: number) => {
      data.hunkReviewedLines.set(hunkId, reviewedLines);
    },
    clearHunkReviewedLines: (hunkId: string) => {
      data.hunkReviewedLines.delete(hunkId);
    },
  };
  return mapDomainEventBatchToPlaytest(events, push, flags);
}

function runBestEffort(op: () => void): void {
  try {
    op();
  } catch {
    // Playtest telemetry is best-effort and must never fail gameplay or saves.
  }
}

/** Formats a PlaytestLogExport document as clean JSON for tools/compare-playtest.ts. */
export function formatPlaytestLogJson(
  summary: PlaytestSummary,
  entries: readonly PlaytestLogEntry[],
  meta: PlaytestExportMeta,
): string {
  return JSON.stringify({ version: PLAYTEST_LOG_VERSION, meta, summary, entries }, null, 2);
}

function persistData(storage: StorageLike | null, data: MutablePlaytestData): void {
  if (storage === null) return;
  runBestEffort(() => {
    storage.setItem(PLAYTEST_LOG_KEY, serializePlaytestData(data));
  });
}

function removePersistedData(storage: StorageLike | null): void {
  if (storage === null) return;
  runBestEffort(() => {
    storage.removeItem(PLAYTEST_LOG_KEY);
  });
}

/** Creates a local device-only playtest telemetry log recorder, hydrating any prior local session. */
export function createPlaytestLog(options: PlaytestLogOptions = {}): PlaytestLog {
  const storage = options.storage ?? null;
  const maxEntries = Math.max(1, Math.trunc(options.maxEntries ?? DEFAULT_MAX_ENTRIES));
  let data = hydratePlaytestFromStorage(storage, maxEntries);

  return {
    record(kind, tSec, wallMs, detail): void {
      appendEntry(data, maxEntries, kind, tSec, wallMs, detail);
      persistData(storage, data);
    },
    recordDomainEvents(events, state, wallMs): void {
      if (recordBatch(events, state, wallMs, data, maxEntries)) persistData(storage, data);
    },
    syncActivityTime(activeTimeSec, deadTimeSec): void {
      data.summary.activeTimeSec = roundSec(activeTimeSec);
      data.summary.deadTimeSec = roundSec(deadTimeSec);
      persistData(storage, data);
    },
    resetRunSummary(): void {
      resetPerRunSummary(data);
      persistData(storage, data);
    },
    getSummary: () => ({ ...data.summary }),
    getEntries: () => [...data.entries],
    clear(): void {
      data = emptyPlaytestData();
      removePersistedData(storage);
    },
    exportPlaytestLogJson(meta): string {
      persistData(storage, data);
      return formatPlaytestLogJson({ ...data.summary }, [...data.entries], meta);
    },
  };
}
