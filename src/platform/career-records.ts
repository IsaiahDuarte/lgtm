import { err, ok } from "../core/assert";
import type { Result } from "../core/assert";
import type { GameEndingId } from "../core/domain-types";
import type { GameState } from "../core/state";
import {
  classifyStorageError,
  createEmptyCareerRecords,
  isRecord,
  MAX_RUN_HISTORY,
  nonNegInt,
  nonNegNum,
  normalizeCareerRecords,
  parseEndingId,
  posOrNull,
  resolveBrowserStorage,
} from "./career-records-codec";
import type {
  CareerRecords,
  CompletedRunEntry,
  PersonalBestKey,
  PersonalBests,
} from "./career-records-codec";
import type { StorageError, StorageLike } from "./storage";

export {
  createEmptyCareerRecords,
  MAX_RUN_HISTORY,
  normalizeCareerRecords,
} from "./career-records-codec";
export type {
  CareerRecords,
  CompletedRunEntry,
  PersonalBestKey,
  PersonalBests,
} from "./career-records-codec";

/** Cross-slot storage key for offline personal bests and completed run history. */
export const CAREER_RECORDS_KEY = "lgtm:career:v1";

/** Optional milestone values (auto-read from state.stats when present, or passed explicitly). */
export interface RunMilestoneSnapshot {
  readonly act1ClearSec?: number | null | undefined;
  readonly act2ClearSec?: number | null | undefined;
  readonly v1ClearSec?: number | null | undefined;
  readonly v1Incidents?: number | null | undefined;
  readonly v1EndingId?: GameEndingId | null | undefined;
  readonly peakDollarsPerSec?: number | undefined;
  readonly bestMttrSec?: number | null | undefined;
  readonly completedAtMs?: number | undefined;
  readonly recordCompletion?: boolean | undefined;
}

/** Result of evaluating a GameState snapshot against existing CareerRecords. */
export interface RecordProgressResult {
  readonly records: CareerRecords;
  readonly brokenPbs: readonly PersonalBestKey[];
  readonly changed: boolean;
}

/** Persistent storage adapter for cross-slot CareerRecords. */
export interface CareerRecordsStore {
  read(): CareerRecords;
  write(records: CareerRecords): Result<CareerRecords, StorageError>;
  clear(): Result<void, StorageError>;
}

interface ResolvedMilestones {
  readonly act1ClearSec: number | null;
  readonly act2Split: number | null;
  readonly act3Split: number | null;
  readonly v1ClearSec: number | null;
  readonly v1Incidents: number;
  readonly v1EndingId: GameEndingId | null;
  readonly peakDollarsPerSec: number;
  readonly bestMttrSec: number | null;
}

const statField = (stats: unknown, key: string): unknown =>
  isRecord(stats) ? stats[key] : undefined;

const splitDuration = (startSec: number | null, endSec: number | null): number | null =>
  startSec !== null && endSec !== null && endSec > startSec ? endSec - startSec : null;

function resolveMilestones(
  state: GameState,
  milestones?: RunMilestoneSnapshot,
): ResolvedMilestones {
  const s: unknown = state.stats;
  const act1ClearSec = posOrNull(milestones?.act1ClearSec ?? statField(s, "act1ClearSec"));
  const act2ClearSec = posOrNull(milestones?.act2ClearSec ?? statField(s, "act2ClearSec"));
  const v1ClearSec = posOrNull(
    milestones?.v1ClearSec ?? statField(s, "v1ClearSec") ?? state.ending?.reachedAtSec,
  );
  const v1IncRaw = milestones?.v1Incidents ?? statField(s, "v1Incidents");
  const v1Incidents =
    typeof v1IncRaw === "number" && Number.isFinite(v1IncRaw)
      ? Math.max(0, Math.floor(v1IncRaw))
      : state.stats.incidentsSurvived;
  const v1EndingId = parseEndingId(
    milestones?.v1EndingId ?? statField(s, "v1EndingId") ?? state.ending?.chosenEndingId,
  );
  const peakDollarsPerSec = Math.max(
    nonNegNum(state.product.dollarsPerSec),
    nonNegNum(milestones?.peakDollarsPerSec ?? statField(s, "peakDollarsPerSec")),
  );
  const bestMttrSec = posOrNull(milestones?.bestMttrSec ?? statField(s, "bestMttrSec"));
  return {
    act1ClearSec,
    act2Split: splitDuration(act1ClearSec, act2ClearSec),
    act3Split: splitDuration(act2ClearSec, v1ClearSec),
    v1ClearSec,
    v1Incidents,
    v1EndingId,
    peakDollarsPerSec,
    bestMttrSec,
  };
}

function pickHigher(
  cur: number,
  next: number,
  key: PersonalBestKey,
  broken: PersonalBestKey[],
): number {
  if (next > cur && next > 0) {
    broken.push(key);
    return next;
  }
  return cur;
}

function pickLower(
  cur: number | null,
  next: number | null,
  key: PersonalBestKey,
  broken: PersonalBestKey[],
): number | null {
  if (next !== null && next > 0 && (cur === null || next < cur)) {
    broken.push(key);
    return next;
  }
  return cur;
}

function evaluateHigherBests(
  cur: PersonalBests,
  state: GameState,
  peakDps: number,
  broken: PersonalBestKey[],
) {
  const s = state.stats;
  const arrBest = Math.max(nonNegNum(state.prestige.lifetimeArr), nonNegNum(state.product.arr));
  return {
    bestArr: pickHigher(cur.bestArr, arrBest, "bestArr", broken),
    peakDollarsPerSec: pickHigher(cur.peakDollarsPerSec, peakDps, "peakDollarsPerSec", broken),
    mostBugsCaught: pickHigher(
      cur.mostBugsCaught,
      nonNegInt(s.bugsCaughtByReview),
      "mostBugsCaught",
      broken,
    ),
    longestCleanStreak: pickHigher(
      cur.longestCleanStreak,
      nonNegInt(s.maxCleanShipStreak),
      "longestCleanStreak",
      broken,
    ),
    bestEagleEyeStreak: pickHigher(
      cur.bestEagleEyeStreak,
      nonNegInt(s.maxEagleEyeStreak),
      "bestEagleEyeStreak",
      broken,
    ),
    longestLgtmStreak: pickHigher(
      cur.longestLgtmStreak,
      nonNegInt(s.maxLgtmStreak),
      "longestLgtmStreak",
      broken,
    ),
  };
}

function evaluatePersonalBests(
  cur: PersonalBests,
  state: GameState,
  m: ResolvedMilestones,
): { readonly personalBests: PersonalBests; readonly broken: readonly PersonalBestKey[] } {
  const broken: PersonalBestKey[] = [];
  const fastestAct1Sec = pickLower(cur.fastestAct1Sec, m.act1ClearSec, "fastestAct1Sec", broken);
  const fastestV1Sec = pickLower(cur.fastestV1Sec, m.v1ClearSec, "fastestV1Sec", broken);
  const higher = evaluateHigherBests(cur, state, m.peakDollarsPerSec, broken);
  const bestMttrSec = pickLower(cur.bestMttrSec, m.bestMttrSec, "bestMttrSec", broken);
  const bestAct2Sec = pickLower(cur.bestAct2Sec, m.act2Split, "bestAct2Sec", broken);
  const bestAct3Sec = pickLower(cur.bestAct3Sec, m.act3Split, "bestAct3Sec", broken);
  return {
    personalBests: {
      fastestAct1Sec,
      fastestV1Sec,
      ...higher,
      bestMttrSec,
      bestAct2Sec,
      bestAct3Sec,
    },
    broken,
  };
}

function buildCompletionEntry(
  state: GameState,
  m: ResolvedMilestones,
  completedAtMs: number,
): CompletedRunEntry | null {
  if (m.v1EndingId === null || m.v1ClearSec === null) return null;
  const accepted = state.stats.hunksAccepted;
  const reviewPct =
    accepted > 0 ? Math.min(100, Math.round((state.stats.hunksReviewed / accepted) * 100)) : 0;
  return {
    endingId: m.v1EndingId,
    clearSec: m.v1ClearSec,
    lifetimeArr: Math.max(nonNegNum(state.prestige.lifetimeArr), nonNegNum(state.product.arr)),
    careerTickets: nonNegInt(state.stats.careerTicketsShipped),
    incidents: m.v1Incidents,
    reviewPct,
    completedAtMs: nonNegInt(completedAtMs),
  };
}

/** Purely folds a GameState (plus optional milestones) into CareerRecords and reports broken PBs. */
export function recordRunProgress(
  records: CareerRecords,
  state: GameState,
  milestones?: RunMilestoneSnapshot,
): RecordProgressResult {
  const m = resolveMilestones(state, milestones);
  const { personalBests, broken } = evaluatePersonalBests(records.personalBests, state, m);
  const entry =
    milestones?.recordCompletion === true
      ? buildCompletionEntry(state, m, milestones.completedAtMs ?? 0)
      : null;
  if (broken.length === 0 && entry === null) return { records, brokenPbs: [], changed: false };
  const unseenSet = new Set<PersonalBestKey>(records.unseenPbKeys);
  for (const key of broken) unseenSet.add(key);
  const runHistory =
    entry !== null ? [entry, ...records.runHistory].slice(0, MAX_RUN_HISTORY) : records.runHistory;
  return {
    records: { version: 1, personalBests, unseenPbKeys: [...unseenSet], runHistory },
    brokenPbs: broken,
    changed: true,
  };
}

/** Clears unseen personal-best badges after the player views the Career Stats tab. */
export function markPbsSeen(records: CareerRecords): CareerRecords {
  return records.unseenPbKeys.length === 0 ? records : { ...records, unseenPbKeys: [] };
}

/** Creates a localStorage-backed CareerRecordsStore persisted under lgtm:career:v1. */
export function createCareerRecordsStore(
  options: { readonly storage?: StorageLike | null } = {},
): CareerRecordsStore {
  const backend = options.storage !== undefined ? options.storage : resolveBrowserStorage();
  const unavailable = (): Result<never, StorageError> =>
    err({ kind: "storage_unavailable", message: "Storage backend is unavailable" });
  return {
    read(): CareerRecords {
      if (backend === null) return createEmptyCareerRecords();
      try {
        const raw = backend.getItem(CAREER_RECORDS_KEY);
        return raw === null ? createEmptyCareerRecords() : normalizeCareerRecords(JSON.parse(raw));
      } catch {
        return createEmptyCareerRecords();
      }
    },
    write(records: CareerRecords): Result<CareerRecords, StorageError> {
      if (backend === null) return unavailable();
      const clean = normalizeCareerRecords(records);
      try {
        backend.setItem(CAREER_RECORDS_KEY, JSON.stringify(clean));
        return ok(clean);
      } catch (error) {
        return err(classifyStorageError(error));
      }
    },
    clear(): Result<void, StorageError> {
      if (backend === null) return unavailable();
      try {
        backend.removeItem(CAREER_RECORDS_KEY);
        return ok(undefined);
      } catch (error) {
        return err(classifyStorageError(error));
      }
    },
  };
}
