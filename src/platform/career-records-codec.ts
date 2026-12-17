import type { GameEndingId } from "../core/domain-types";
import type { StorageError, StorageLike } from "./storage";

/** Maximum completed runs retained in offline history (newest first). */
export const MAX_RUN_HISTORY = 12;

/** All tracked offline personal best metric keys. */
export type PersonalBestKey =
  | "fastestAct1Sec"
  | "fastestV1Sec"
  | "bestArr"
  | "peakDollarsPerSec"
  | "mostBugsCaught"
  | "longestCleanStreak"
  | "bestEagleEyeStreak"
  | "longestLgtmStreak"
  | "bestMttrSec"
  | "bestAct2Sec"
  | "bestAct3Sec";

const ALL_PB_KEYS: readonly PersonalBestKey[] = [
  "fastestAct1Sec",
  "fastestV1Sec",
  "bestArr",
  "peakDollarsPerSec",
  "mostBugsCaught",
  "longestCleanStreak",
  "bestEagleEyeStreak",
  "longestLgtmStreak",
  "bestMttrSec",
  "bestAct2Sec",
  "bestAct3Sec",
];

/** Best-ever metrics persisted across all 3 save slots. */
export interface PersonalBests {
  readonly fastestAct1Sec: number | null;
  readonly fastestV1Sec: number | null;
  readonly bestArr: number;
  readonly peakDollarsPerSec: number;
  readonly mostBugsCaught: number;
  readonly longestCleanStreak: number;
  readonly bestEagleEyeStreak: number;
  readonly longestLgtmStreak: number;
  readonly bestMttrSec: number | null;
  readonly bestAct2Sec: number | null;
  readonly bestAct3Sec: number | null;
}

/** Summary of a completed V1 run stored in offline career history. */
export interface CompletedRunEntry {
  readonly endingId: GameEndingId;
  readonly clearSec: number;
  readonly lifetimeArr: number;
  readonly careerTickets: number;
  readonly incidents: number;
  readonly reviewPct: number;
  readonly completedAtMs: number;
}

/** Root persisted offline career records envelope (v1). */
export interface CareerRecords {
  readonly version: 1;
  readonly personalBests: PersonalBests;
  readonly unseenPbKeys: readonly PersonalBestKey[];
  readonly runHistory: readonly CompletedRunEntry[];
}

const DEFAULT_PBS: PersonalBests = {
  fastestAct1Sec: null,
  fastestV1Sec: null,
  bestArr: 0,
  peakDollarsPerSec: 0,
  mostBugsCaught: 0,
  longestCleanStreak: 0,
  bestEagleEyeStreak: 0,
  longestLgtmStreak: 0,
  bestMttrSec: null,
  bestAct2Sec: null,
  bestAct3Sec: null,
};

/** Returns a fresh zeroed CareerRecords object. */
export function createEmptyCareerRecords(): CareerRecords {
  return { version: 1, personalBests: { ...DEFAULT_PBS }, unseenPbKeys: [], runHistory: [] };
}

/** Runtime plain-object type guard without casts. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Clamps an untrusted value to a finite non-negative number (default 0). */
export function nonNegNum(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

/** Clamps an untrusted value to a non-negative integer (default 0). */
export function nonNegInt(value: unknown): number {
  return Math.floor(nonNegNum(value));
}

/** Validates an untrusted value as a strictly positive finite number or null. */
export function posOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

/** Validates a canonical V1 ending identifier. */
export function parseEndingId(value: unknown): GameEndingId | null {
  return value === "ending_review_true" || value === "ending_lgtm_chaos" ? value : null;
}

function isPbKey(value: unknown): value is PersonalBestKey {
  return typeof value === "string" && ALL_PB_KEYS.some((key) => key === value);
}

function normalizeEntry(raw: unknown): CompletedRunEntry | null {
  if (!isRecord(raw)) return null;
  const endingId = parseEndingId(raw["endingId"]);
  const clearSec = posOrNull(raw["clearSec"]);
  if (endingId === null || clearSec === null) return null;
  return {
    endingId,
    clearSec,
    lifetimeArr: nonNegNum(raw["lifetimeArr"]),
    careerTickets: nonNegInt(raw["careerTickets"]),
    incidents: nonNegInt(raw["incidents"]),
    reviewPct: Math.min(100, Math.round(nonNegNum(raw["reviewPct"]))),
    completedAtMs: nonNegInt(raw["completedAtMs"]),
  };
}

function normalizePersonalBests(raw: unknown): PersonalBests {
  const pb = isRecord(raw) ? raw : {};
  return {
    fastestAct1Sec: posOrNull(pb["fastestAct1Sec"]),
    fastestV1Sec: posOrNull(pb["fastestV1Sec"]),
    bestArr: nonNegNum(pb["bestArr"]),
    peakDollarsPerSec: nonNegNum(pb["peakDollarsPerSec"]),
    mostBugsCaught: nonNegInt(pb["mostBugsCaught"]),
    longestCleanStreak: nonNegInt(pb["longestCleanStreak"]),
    bestEagleEyeStreak: nonNegInt(pb["bestEagleEyeStreak"]),
    longestLgtmStreak: nonNegInt(pb["longestLgtmStreak"]),
    bestMttrSec: posOrNull(pb["bestMttrSec"]),
    bestAct2Sec: posOrNull(pb["bestAct2Sec"]),
    bestAct3Sec: posOrNull(pb["bestAct3Sec"]),
  };
}

/** Validates and clamps untrusted JSON into a clean CareerRecords object. */
export function normalizeCareerRecords(raw: unknown): CareerRecords {
  if (!isRecord(raw)) return createEmptyCareerRecords();
  const unseenSet = new Set<PersonalBestKey>();
  if (Array.isArray(raw["unseenPbKeys"])) {
    for (const item of raw["unseenPbKeys"]) {
      if (isPbKey(item)) unseenSet.add(item);
    }
  }
  const runHistory: CompletedRunEntry[] = [];
  if (Array.isArray(raw["runHistory"])) {
    for (const item of raw["runHistory"]) {
      const parsed = normalizeEntry(item);
      if (parsed !== null) runHistory.push(parsed);
      if (runHistory.length >= MAX_RUN_HISTORY) break;
    }
  }
  return {
    version: 1,
    personalBests: normalizePersonalBests(raw["personalBests"]),
    unseenPbKeys: [...unseenSet],
    runHistory,
  };
}

/** Classifies a caught storage I/O exception into a typed StorageError. */
export function classifyStorageError(error: unknown): StorageError {
  if (!(error instanceof Error)) return { kind: "io_error", message: String(error) };
  if (error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED") {
    return { kind: "quota_exceeded", message: error.message };
  }
  return {
    kind: error.name === "SecurityError" ? "security_error" : "io_error",
    message: error.message,
  };
}

/** Resolves globalThis.localStorage safely without throwing in restricted contexts. */
export function resolveBrowserStorage(): StorageLike | null {
  try {
    return "localStorage" in globalThis ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}
