import type { ActNumber } from "../core/domain-types";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { mapDomainEventBatchToPlaytest, mergeRapidSessionStart } from "./playtest-log-map";
import type { PlaytestEntryPusher } from "./playtest-log-map";
import type { StorageLike } from "./storage";

/** Schema version for exported local playtest telemetry logs. */
export const PLAYTEST_LOG_VERSION = 1;

export const PLAYTEST_EVENT_KINDS = [
  "session_start",
  "session_end",
  "first_buy",
  "first_ship",
  "upgrade_bought",
  "ticket_shipped",
  "incident_triggered",
  "incident_resolved",
  "golden_prompt_spawned",
  "golden_prompt_tapped",
  "golden_prompt_missed",
  "flow_activated",
  "swipe_lgtm",
  "review_catch",
  "review_clean",
  "review_steps",
  "act_advanced",
  "boss_started",
  "boss_result",
  "layoffs_triggered",
  "job_hop_offered",
  "combo_peak",
  "hunk_crit",
  "one_shot",
  "ship_jackpot",
  "vibe_check_revealed",
  "surge_started",
  "rewrite_completed",
  "sticker_dropped",
  "autopilot_ended",
] as const;

/** Canonical milestone and interaction events tracked for sim calibration (spec-v1.md Rule Zero). */
export type PlaytestEventKind = (typeof PLAYTEST_EVENT_KINDS)[number];
export type PlaytestEntryDetail = Readonly<Record<string, string | number | boolean>>;

export interface PlaytestLogEntry {
  readonly tSec: number;
  readonly wallMs: number;
  readonly kind: PlaytestEventKind;
  readonly detail?: PlaytestEntryDetail;
}

export interface PlaytestSummary {
  readonly swipeCount: number;
  readonly reviewCount: number;
  readonly deadTimeSec: number;
  readonly activeTimeSec: number;
  readonly firstBuySec: number | null;
  readonly firstShipSec: number | null;
}

export interface PlaytestExportMeta {
  readonly appVersion: string;
  readonly seed: number;
  readonly act: ActNumber;
  readonly exportedAtMs: number;
  readonly target?: string;
}

export interface PlaytestLogExport {
  readonly version: number;
  readonly meta: PlaytestExportMeta;
  readonly summary: PlaytestSummary;
  readonly entries: readonly PlaytestLogEntry[];
}

export interface PlaytestLog {
  record(kind: PlaytestEventKind, tSec: number, wallMs: number, detail?: PlaytestEntryDetail): void;
  recordDomainEvents(events: readonly DomainEvent[], state: GameState, wallMs: number): void;
  syncActivityTime(activeTimeSec: number, deadTimeSec: number): void;
  getSummary(): PlaytestSummary;
  getEntries(): readonly PlaytestLogEntry[];
  clear(): void;
  exportPlaytestLogJson(meta: PlaytestExportMeta): string;
}

export interface PlaytestLogOptions {
  readonly storage?: StorageLike | null;
  readonly maxEntries?: number;
}

const PLAYTEST_LOG_KEY = "lgtm:playtest-log:v1";
const DEFAULT_MAX_ENTRIES = 2000;

type MutableSummary = { -readonly [K in keyof PlaytestSummary]: PlaytestSummary[K] };
interface MutablePlaytestData {
  entries: PlaytestLogEntry[];
  summary: MutableSummary;
  peakCombo: number;
}

const emptyData = (): MutablePlaytestData => ({
  entries: [],
  summary: {
    swipeCount: 0,
    reviewCount: 0,
    deadTimeSec: 0,
    activeTimeSec: 0,
    firstBuySec: null,
    firstShipSec: null,
  },
  peakCombo: 0,
});

const clampNonNeg = (v: number): number => (Number.isFinite(v) ? Math.max(0, v) : 0);
const roundSec = (v: number): number => Math.round(clampNonNeg(v) * 100) / 100;
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isScalar = (v: unknown): v is string | number | boolean =>
  typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v));

const parseEventKind = (value: unknown): PlaytestEventKind | null =>
  PLAYTEST_EVENT_KINDS.find((kind) => kind === value) ?? null;

function hydrateDetail(raw: unknown): PlaytestEntryDetail | undefined {
  if (!isRecord(raw)) return undefined;
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (isScalar(v)) out[k] = v;
  }
  return out;
}

function hydrateEntry(raw: unknown): PlaytestLogEntry | null {
  if (!isRecord(raw)) return null;
  const kind = parseEventKind(raw["kind"]);
  const tSec = raw["tSec"];
  const wallMs = raw["wallMs"];
  if (kind === null || typeof tSec !== "number" || typeof wallMs !== "number") return null;
  const detail = raw["detail"] !== undefined ? hydrateDetail(raw["detail"]) : undefined;
  return {
    tSec: roundSec(tSec),
    wallMs: Math.trunc(clampNonNeg(wallMs)),
    kind,
    ...(detail !== undefined ? { detail } : {}),
  };
}

function hydrateFromStorage(storage: StorageLike | null, maxEntries: number): MutablePlaytestData {
  if (storage === null) return emptyData();
  try {
    const rawText = storage.getItem(PLAYTEST_LOG_KEY);
    if (rawText === null) return emptyData();
    const parsed: unknown = JSON.parse(rawText);
    if (!isRecord(parsed) || !Array.isArray(parsed["entries"])) return emptyData();
    const entries = parsed["entries"].map(hydrateEntry).filter((e) => e !== null);
    const raw = isRecord(parsed["summary"]) ? parsed["summary"] : parsed;
    const num = (k: string): number => (typeof raw[k] === "number" ? clampNonNeg(raw[k]) : 0);
    const nullSec = (k: string): number | null =>
      typeof raw[k] === "number" && Number.isFinite(raw[k]) ? roundSec(raw[k]) : null;
    const trimmed = entries.slice(-maxEntries);
    const peakCombo = trimmed.reduce((peak, entry) => {
      const count = entry.kind === "combo_peak" ? entry.detail?.["comboCount"] : undefined;
      return typeof count === "number" && count > peak ? count : peak;
    }, 0);
    return {
      entries: trimmed,
      summary: {
        swipeCount: Math.trunc(num("swipeCount")),
        reviewCount: Math.trunc(num("reviewCount")),
        deadTimeSec: roundSec(num("deadTimeSec")),
        activeTimeSec: roundSec(num("activeTimeSec")),
        firstBuySec: nullSec("firstBuySec"),
        firstShipSec: nullSec("firstShipSec"),
      },
      peakCombo,
    };
  } catch {
    return emptyData();
  }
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
  const entry: PlaytestLogEntry = {
    tSec: safeTSec,
    wallMs: Math.trunc(clampNonNeg(wallMs)),
    kind,
    ...(detail !== undefined ? { detail } : {}),
  };
  const merged = mergeRapidSessionStart(data.entries[data.entries.length - 1], entry);
  if (merged !== null) {
    data.entries[data.entries.length - 1] = merged;
    return;
  }
  data.entries.push(entry);
  if (data.entries.length > maxEntries) data.entries.splice(0, data.entries.length - maxEntries);
  const { summary } = data;
  if (kind === "swipe_lgtm") summary.swipeCount += 1;
  if (kind === "review_catch" || kind === "review_clean") summary.reviewCount += 1;
  if (kind === "first_buy" && summary.firstBuySec === null) summary.firstBuySec = safeTSec;
  if (kind === "first_ship" && summary.firstShipSec === null) summary.firstShipSec = safeTSec;
}

function recordBatch(
  events: readonly DomainEvent[],
  state: GameState,
  wallMs: number,
  data: MutablePlaytestData,
  maxEntries: number,
): boolean {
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

/** Creates a local device-only playtest telemetry log recorder, hydrating any prior local session. */
export function createPlaytestLog(options: PlaytestLogOptions = {}): PlaytestLog {
  const storage = options.storage ?? null;
  const maxEntries = Math.max(1, Math.trunc(options.maxEntries ?? DEFAULT_MAX_ENTRIES));
  let data = hydrateFromStorage(storage, maxEntries);
  const persist = (): void => {
    if (storage === null) return;
    runBestEffort(() => {
      storage.setItem(PLAYTEST_LOG_KEY, JSON.stringify(data));
    });
  };

  return {
    record(kind, tSec, wallMs, detail): void {
      appendEntry(data, maxEntries, kind, tSec, wallMs, detail);
      persist();
    },
    recordDomainEvents(events, state, wallMs): void {
      if (recordBatch(events, state, wallMs, data, maxEntries)) persist();
    },
    syncActivityTime(activeTimeSec, deadTimeSec): void {
      data.summary.activeTimeSec = roundSec(activeTimeSec);
      data.summary.deadTimeSec = roundSec(deadTimeSec);
      persist();
    },
    getSummary: () => ({ ...data.summary }),
    getEntries: () => [...data.entries],
    clear(): void {
      data = emptyData();
      if (storage === null) return;
      runBestEffort(() => {
        storage.removeItem(PLAYTEST_LOG_KEY);
      });
    },
    exportPlaytestLogJson(meta): string {
      persist();
      return formatPlaytestLogJson({ ...data.summary }, [...data.entries], meta);
    },
  };
}
