import type { ActNumber } from "../core/domain-types";
import type { StorageLike } from "./storage";

export const PLAYTEST_LOG_KEY = "lgtm:playtest-log:v1";
export const NEW_RUN_RESET_TOLERANCE_SEC = 1;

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
  readonly lifetimeSwipeCount: number;
  readonly lifetimeReviewCount: number;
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

export type MutableSummary = { -readonly [K in keyof PlaytestSummary]: PlaytestSummary[K] };

/** Internal mutable backing store for the local playtest telemetry recorder. */
export interface MutablePlaytestData {
  entries: PlaytestLogEntry[];
  summary: MutableSummary;
  peakCombo: number;
  lastRunTSec: number | null;
  readonly hunkReviewedLines: Map<string, number>;
}

/** Clamps a numeric telemetry value to a finite non-negative number. */
export const clampNonNeg = (v: number): number => (Number.isFinite(v) ? Math.max(0, v) : 0);

/** Rounds a non-negative timestamp in seconds to 2 decimal places. */
export const roundSec = (v: number): number => Math.round(clampNonNeg(v) * 100) / 100;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isScalar = (v: unknown): v is string | number | boolean =>
  typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v));

const parseEventKind = (value: unknown): PlaytestEventKind | null =>
  PLAYTEST_EVENT_KINDS.find((kind) => kind === value) ?? null;

/** Creates a fresh, empty playtest data store. */
export function emptyPlaytestData(): MutablePlaytestData {
  return {
    entries: [],
    summary: {
      swipeCount: 0,
      reviewCount: 0,
      lifetimeSwipeCount: 0,
      lifetimeReviewCount: 0,
      deadTimeSec: 0,
      activeTimeSec: 0,
      firstBuySec: null,
      firstShipSec: null,
    },
    peakCombo: 0,
    lastRunTSec: null,
    hunkReviewedLines: new Map(),
  };
}

/** Returns true when elapsed game time moved backwards enough to indicate a fresh run. */
export function isNewRunTimestamp(lastRunTSec: number | null, nextTSec: number): boolean {
  return lastRunTSec !== null && nextTSec + NEW_RUN_RESET_TOLERANCE_SEC < lastRunTSec;
}

/** Resets per-run summary counters and milestones while preserving lifetime totals. */
export function resetPerRunSummary(data: MutablePlaytestData): void {
  data.summary.swipeCount = 0;
  data.summary.reviewCount = 0;
  data.summary.deadTimeSec = 0;
  data.summary.activeTimeSec = 0;
  data.summary.firstBuySec = null;
  data.summary.firstShipSec = null;
  data.peakCombo = 0;
  data.hunkReviewedLines.clear();
}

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

function hydrateSummary(raw: Record<string, unknown>): MutableSummary {
  const num = (k: string): number => (typeof raw[k] === "number" ? clampNonNeg(raw[k]) : 0);
  const nullSec = (k: string): number | null =>
    typeof raw[k] === "number" && Number.isFinite(raw[k]) ? roundSec(raw[k]) : null;
  const swipeCount = Math.trunc(num("swipeCount"));
  const reviewCount = Math.trunc(num("reviewCount"));
  const lifetimeSwipeCount =
    typeof raw["lifetimeSwipeCount"] === "number"
      ? Math.max(swipeCount, Math.trunc(clampNonNeg(raw["lifetimeSwipeCount"])))
      : swipeCount;
  const lifetimeReviewCount =
    typeof raw["lifetimeReviewCount"] === "number"
      ? Math.max(reviewCount, Math.trunc(clampNonNeg(raw["lifetimeReviewCount"])))
      : reviewCount;
  return {
    swipeCount,
    reviewCount,
    lifetimeSwipeCount,
    lifetimeReviewCount,
    deadTimeSec: roundSec(num("deadTimeSec")),
    activeTimeSec: roundSec(num("activeTimeSec")),
    firstBuySec: nullSec("firstBuySec"),
    firstShipSec: nullSec("firstShipSec"),
  };
}

/** Hydrates persisted playtest telemetry from local storage, falling back safely on corruption. */
export function hydratePlaytestFromStorage(
  storage: StorageLike | null,
  maxEntries: number,
): MutablePlaytestData {
  if (storage === null) return emptyPlaytestData();
  try {
    const rawText = storage.getItem(PLAYTEST_LOG_KEY);
    if (rawText === null) return emptyPlaytestData();
    const parsed: unknown = JSON.parse(rawText);
    if (!isRecord(parsed) || !Array.isArray(parsed["entries"])) return emptyPlaytestData();
    const entries = parsed["entries"].map(hydrateEntry).filter((e) => e !== null);
    const raw = isRecord(parsed["summary"]) ? parsed["summary"] : parsed;
    const trimmed = entries.slice(-maxEntries);
    const peakCombo = trimmed.reduce((peak, entry) => {
      const count = entry.kind === "combo_peak" ? entry.detail?.["comboCount"] : undefined;
      return typeof count === "number" && count > peak ? count : peak;
    }, 0);
    const lastEntry = trimmed[trimmed.length - 1];
    return {
      entries: trimmed,
      summary: hydrateSummary(raw),
      peakCombo,
      lastRunTSec: lastEntry !== undefined ? lastEntry.tSec : null,
      hunkReviewedLines: new Map(),
    };
  } catch {
    return emptyPlaytestData();
  }
}

/** Serializes only persisted fields of MutablePlaytestData (omitting transient maps). */
export function serializePlaytestData(data: MutablePlaytestData): string {
  return JSON.stringify({
    entries: data.entries,
    summary: data.summary,
    peakCombo: data.peakCombo,
  });
}

const SESSION_START_DEBOUNCE_MS = 2_000;
const SESSION_START_COALESCE_MS = 30_000;

/** Merges consecutive rapid session_start bursts (e.g. HMR or quick refreshes) into one entry. */
export function mergeRapidSessionStart(
  prev: PlaytestLogEntry | undefined,
  next: PlaytestLogEntry,
): PlaytestLogEntry | null {
  if (prev?.kind !== "session_start" || next.kind !== "session_start") return null;
  if (next.tSec + NEW_RUN_RESET_TOLERANCE_SEC < prev.tSec) return null;
  if (Math.abs(next.wallMs - prev.wallMs) > SESSION_START_COALESCE_MS) return null;
  if (prev.detail?.["slot"] !== next.detail?.["slot"]) return null;
  if (prev.detail?.["act"] !== next.detail?.["act"]) return null;
  const prevCount = typeof prev.detail?.["reloads"] === "number" ? prev.detail["reloads"] : 1;
  return {
    ...next,
    detail: { ...prev.detail, ...next.detail, reloads: prevCount + 1 },
  };
}

/**
 * Debounces rapid `<2s` session_start bursts even when gameplay events landed in between
 * (e.g., focus/visibility/reload storms during high-rate Endless shipping).
 */
export function findRecentSessionStartBurstIndex(
  entries: readonly PlaytestLogEntry[],
  next: PlaytestLogEntry,
): number {
  if (next.kind !== "session_start") return -1;
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const candidate = entries[i];
    if (candidate === undefined) continue;
    if (Math.abs(next.wallMs - candidate.wallMs) >= SESSION_START_DEBOUNCE_MS) return -1;
    if (candidate.kind !== "session_start") continue;
    if (next.tSec + NEW_RUN_RESET_TOLERANCE_SEC < candidate.tSec) return -1;
    return i;
  }
  return -1;
}
