import { err, ok } from "../../src/core/assert";
import type { Result } from "../../src/core/assert";
import { ACT1_TICKETS } from "../../src/core/content/tickets";

const RUNTIME_ID_SEPARATOR = "#";

const FILLER_BY_BASE_ID: ReadonlyMap<string, boolean> = new Map(
  ACT1_TICKETS.map((ticket) => [ticket.id, ticket.isFiller]),
);

/** Normalized playtest telemetry consumed by tools/compare-playtest.ts. */
export interface PlaytestLog {
  readonly schemaVersion: number;
  readonly seed?: number;
  readonly activeTimeSec: number;
  readonly deadTimeSec: number;
  readonly firstPurchaseSec: number | null;
  readonly firstShipSec: number | null;
  readonly buyTimestampsSec: readonly number[];
  readonly ticketShipTimesSec: readonly number[];
  readonly hunksAccepted: number;
  readonly hunksReviewed: number;
  readonly incidentCount: number;
  readonly firstIncidentSec?: number | null;
}

interface ParsedSummary {
  readonly activeTimeSec: number;
  readonly deadTimeSec: number;
  readonly firstBuySec: number | null;
  readonly firstShipSec: number | null;
  readonly swipeCount: number;
  readonly reviewCount: number;
}

interface ParsedEntryMetrics {
  readonly buyTimestampsSec: readonly number[];
  readonly ticketShipTimesSec: readonly number[];
  readonly incidentCount: number;
  readonly firstIncidentSec: number | null;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readNonNegNumber(obj: Record<string, unknown>, key: string): Result<number, string> {
  const val = obj[key];
  if (typeof val !== "number" || !Number.isFinite(val) || val < 0) {
    return err(`Field "${key}" must be a non-negative finite number`);
  }
  return ok(val);
}

function readNullableNonNegNumber(
  obj: Record<string, unknown>,
  key: string,
): Result<number | null, string> {
  const val = obj[key];
  if (val === null || val === undefined) return ok(null);
  if (typeof val !== "number" || !Number.isFinite(val) || val < 0) {
    return err(`Field "${key}" must be null or a non-negative finite number`);
  }
  return ok(val);
}

function isFillerTicketId(ticketId: string): boolean {
  const sepIndex = ticketId.indexOf(RUNTIME_ID_SEPARATOR);
  const baseId = sepIndex > 0 ? ticketId.slice(0, sepIndex) : ticketId;
  const known = FILLER_BY_BASE_ID.get(baseId);
  if (known !== undefined) return known;
  return baseId.startsWith("t-filler-") || baseId.startsWith("t-bug-");
}

function parseMetaSeed(rawMeta: unknown): Result<number, string> {
  if (!isPlainRecord(rawMeta)) return err('Field "meta" must be a JSON object');
  const seed = rawMeta["seed"];
  if (typeof seed !== "number" || !Number.isInteger(seed)) {
    return err('Field "meta.seed" must be an integer');
  }
  return ok(seed);
}

function parseSummary(rawSummary: unknown): Result<ParsedSummary, string> {
  if (!isPlainRecord(rawSummary)) return err('Field "summary" must be a JSON object');
  const activeTimeSec = readNonNegNumber(rawSummary, "activeTimeSec");
  if (!activeTimeSec.ok) return activeTimeSec;
  const deadTimeSec = readNonNegNumber(rawSummary, "deadTimeSec");
  if (!deadTimeSec.ok) return deadTimeSec;
  const swipeCount = readNonNegNumber(rawSummary, "swipeCount");
  if (!swipeCount.ok) return swipeCount;
  const reviewCount = readNonNegNumber(rawSummary, "reviewCount");
  if (!reviewCount.ok) return reviewCount;
  const firstBuySec = readNullableNonNegNumber(rawSummary, "firstBuySec");
  if (!firstBuySec.ok) return firstBuySec;
  const firstShipSec = readNullableNonNegNumber(rawSummary, "firstShipSec");
  if (!firstShipSec.ok) return firstShipSec;
  return ok({
    activeTimeSec: activeTimeSec.value,
    deadTimeSec: deadTimeSec.value,
    swipeCount: swipeCount.value,
    reviewCount: reviewCount.value,
    firstBuySec: firstBuySec.value,
    firstShipSec: firstShipSec.value,
  });
}

function shouldIncludeShippedTicket(entry: Record<string, unknown>): boolean {
  const detail = entry["detail"];
  if (!isPlainRecord(detail)) return true;
  const ticketId = detail["ticketId"];
  if (typeof ticketId !== "string") return true;
  return !isFillerTicketId(ticketId);
}

function parseEntries(rawEntries: unknown): Result<ParsedEntryMetrics, string> {
  if (!Array.isArray(rawEntries)) return err('Field "entries" must be an array');
  const buyTimestampsSec: number[] = [];
  const ticketShipTimesSec: number[] = [];
  let incidentCount = 0;
  let firstIncidentSec: number | null = null;

  for (const item of rawEntries) {
    if (!isPlainRecord(item)) return err('Field "entries" contains a non-object entry');
    const tSec = readNonNegNumber(item, "tSec");
    if (!tSec.ok) return tSec;
    const kind = item["kind"];
    if (typeof kind !== "string") return err('Entry field "kind" must be a string');

    if (kind === "upgrade_bought") {
      buyTimestampsSec.push(tSec.value);
    } else if (kind === "ticket_shipped" && shouldIncludeShippedTicket(item)) {
      ticketShipTimesSec.push(tSec.value);
    } else if (kind === "incident_triggered") {
      incidentCount += 1;
      firstIncidentSec ??= tSec.value;
    }
  }
  return ok({ buyTimestampsSec, ticketShipTimesSec, incidentCount, firstIncidentSec });
}

/** Validates and parses a PlaytestLogExport JSON payload into a normalized PlaytestLog without casts. */
export function parsePlaytestLog(raw: unknown): Result<PlaytestLog, string> {
  if (!isPlainRecord(raw)) return err("Playtest log root must be a JSON object");
  const version = readNonNegNumber(raw, "version");
  if (!version.ok) return version;
  if (!Number.isInteger(version.value) || version.value < 1) {
    return err('Field "version" must be a positive integer');
  }
  const seed = parseMetaSeed(raw["meta"]);
  if (!seed.ok) return seed;
  const summary = parseSummary(raw["summary"]);
  if (!summary.ok) return summary;
  const entries = parseEntries(raw["entries"]);
  if (!entries.ok) return entries;

  return ok({
    schemaVersion: version.value,
    seed: seed.value,
    activeTimeSec: summary.value.activeTimeSec,
    deadTimeSec: summary.value.deadTimeSec,
    firstPurchaseSec: summary.value.firstBuySec,
    firstShipSec: summary.value.firstShipSec,
    buyTimestampsSec: entries.value.buyTimestampsSec,
    ticketShipTimesSec: entries.value.ticketShipTimesSec,
    hunksAccepted: summary.value.swipeCount + summary.value.reviewCount,
    hunksReviewed: summary.value.reviewCount,
    incidentCount: entries.value.incidentCount,
    firstIncidentSec: entries.value.firstIncidentSec,
  });
}
