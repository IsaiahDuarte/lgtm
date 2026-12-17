import type { ActNumber } from "../core/domain-types";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import type { StorageLike } from "./storage";

/** Schema version for exported local playtest telemetry logs. */
export const PLAYTEST_LOG_VERSION = 1;

const PLAYTEST_EVENT_KINDS = [
  "session_start",
  "session_end",
  "first_buy",
  "first_ship",
  "upgrade_bought",
  "ticket_shipped",
  "incident_triggered",
  "incident_resolved",
  "golden_prompt_tapped",
  "flow_activated",
  "swipe_lgtm",
  "review_catch",
  "review_clean",
  "act_advanced",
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
    return {
      entries: entries.slice(-maxEntries),
      summary: {
        swipeCount: Math.trunc(num("swipeCount")),
        reviewCount: Math.trunc(num("reviewCount")),
        deadTimeSec: roundSec(num("deadTimeSec")),
        activeTimeSec: roundSec(num("activeTimeSec")),
        firstBuySec: nullSec("firstBuySec"),
        firstShipSec: nullSec("firstShipSec"),
      },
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
  data.entries.push({
    tSec: safeTSec,
    wallMs: Math.trunc(clampNonNeg(wallMs)),
    kind,
    ...(detail !== undefined ? { detail } : {}),
  });
  if (data.entries.length > maxEntries) data.entries.splice(0, data.entries.length - maxEntries);
  const { summary } = data;
  if (kind === "swipe_lgtm") summary.swipeCount += 1;
  if (kind === "review_catch" || kind === "review_clean") summary.reviewCount += 1;
  if (kind === "first_buy" && summary.firstBuySec === null) summary.firstBuySec = safeTSec;
  if (kind === "first_ship" && summary.firstShipSec === null) summary.firstShipSec = safeTSec;
}

type EntryAdder = (kind: PlaytestEventKind, detail?: PlaytestEntryDetail) => void;

function mapProgression(ev: DomainEvent, push: EntryAdder, summary: MutableSummary): boolean {
  if (ev.type === "UpgradePurchased") {
    if (summary.firstBuySec === null) push("first_buy", { upgradeId: ev.upgradeId });
    push("upgrade_bought", { category: ev.category, upgradeId: ev.upgradeId, level: ev.newLevel });
    return true;
  }
  if (ev.type === "TicketShipped") {
    if (summary.firstShipSec === null) push("first_ship", { ticketId: ev.ticketId });
    push("ticket_shipped", { ticketId: ev.ticketId, escapedBugs: ev.escapedBugCount });
    return true;
  }
  if (ev.type === "IncidentTriggered") {
    const { incidentId, bugType, severity } = ev;
    push("incident_triggered", { incidentId, bugType, severity });
    return true;
  }
  if (ev.type === "IncidentResolved") {
    const { incidentId, resolution, tier } = ev;
    push("incident_resolved", { incidentId, resolution, tier });
    return true;
  }
  return false;
}

function mapInteraction(ev: DomainEvent, push: EntryAdder): boolean {
  if (ev.type === "GoldenPromptActivated") push("golden_prompt_tapped", { eventId: ev.eventId });
  else if (ev.type === "FlowStateActivated")
    push("flow_activated", { durationSec: ev.durationSec });
  else if (ev.type === "HunkAccepted" && ev.viaLgtm) push("swipe_lgtm", { hadBug: ev.hadBug });
  else if (ev.type === "BugCaught")
    push("review_catch", { bugType: ev.bugType, source: ev.source });
  else if (ev.type === "ReviewCompletedClean") push("review_clean");
  else if (ev.type === "ActAdvanced") {
    const { from, to, careerLevel } = ev;
    push("act_advanced", { from, to, careerLevel });
  } else return false;
  return true;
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
  let didAppend = false;
  const push: EntryAdder = (kind, detail) => {
    appendEntry(data, maxEntries, kind, state.clock.elapsedSec, wallMs, detail);
  };
  for (const ev of events) {
    if (mapProgression(ev, push, data.summary) || mapInteraction(ev, push)) didAppend = true;
  }
  return didAppend;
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
