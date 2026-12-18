/**
 * Pure presentation model for the offline Career Stats tab (`career-stats.ts`):
 * 9 Personal Best tiles, Act 1/2/3 splits, and last-12 Run History formatting.
 */
import type { ActNumber, GameEndingId } from "../core/domain-types";
import type { GameState } from "../core/state";
import { formatCountdown, formatDollars, formatNumber } from "./format";

const SEC_PER_MIN = 60;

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

export interface PersonalBestsView {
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

export interface CompletedRunSummary {
  readonly endingId: GameEndingId;
  readonly clearSec: number;
  readonly lifetimeArr: number;
  readonly careerTickets: number;
  readonly incidents: number;
  readonly reviewPct: number;
  readonly completedAtMs: number;
}

export interface CareerRecordsView {
  readonly version: 1;
  readonly personalBests: PersonalBestsView;
  readonly unseenPbKeys: readonly PersonalBestKey[];
  readonly runHistory: readonly CompletedRunSummary[];
}

export interface PbTileModel {
  readonly key: PersonalBestKey;
  readonly label: string;
  readonly iconId: string;
  readonly value: string;
  readonly emptyHint: string;
  readonly hasValue: boolean;
  readonly isNew: boolean;
}

export interface ActSplitModel {
  readonly act: ActNumber;
  readonly label: string;
  readonly value: string;
  readonly hasValue: boolean;
  readonly isNew: boolean;
}

export interface RunHistoryRowModel {
  readonly endingId: GameEndingId;
  readonly endingLabel: string;
  readonly clearTime: string;
  readonly arrText: string;
  readonly ticketsText: string;
  readonly incidentsText: string;
  readonly reviewPctText: string;
  readonly dateText: string;
}

export interface CareerStatsModel {
  readonly pbTiles: readonly PbTileModel[];
  readonly actSplits: readonly ActSplitModel[];
  readonly runHistory: readonly RunHistoryRowModel[];
}

export interface PbSpec {
  readonly key: PersonalBestKey;
  readonly label: string;
  readonly iconId: string;
  readonly emptyHint: string;
  readonly read: (p: PersonalBestsView, s: GameState) => string | null;
}

export const EMPTY_CAREER_RECORDS: CareerRecordsView = {
  version: 1,
  personalBests: {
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
  },
  unseenPbKeys: [],
  runHistory: [],
};

/** Formats MTTR in tenths under 60s (`8.4s`) or `m:ss` / `h:mm:ss` for longer durations. */
export function formatMttr(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "—";
  return sec < SEC_PER_MIN ? `${sec.toFixed(1)}s` : formatCountdown(sec);
}

const fmtDate = (ms: number): string =>
  Number.isFinite(ms) && ms > 0
    ? `${String(new Date(ms).getUTCMonth() + 1)}/${String(new Date(ms).getUTCDate())}`
    : "—";

const pos = (v: number, fmt: (n: number) => string): string | null => (v > 0 ? fmt(v) : null);
const clock = (v: number | null): string | null => (v !== null ? formatCountdown(v) : null);

const pb = (
  key: PersonalBestKey,
  label: string,
  iconId: string,
  emptyHint: string,
  read: (p: PersonalBestsView, s: GameState) => string | null,
): PbSpec => ({ key, label, iconId, emptyHint, read });

export const PB_SPECS: readonly PbSpec[] = [
  pb("fastestAct1Sec", "Fastest Act 1", "clock", "Promote to Act 2", (p) =>
    clock(p.fastestAct1Sec),
  ),
  pb("fastestV1Sec", "Fastest V1", "flag", "Reach a V1 ending", (p) => clock(p.fastestV1Sec)),
  pb("bestArr", "Career ARR", "dollar", "Ship PRs for ARR", (p, s) =>
    pos(Math.max(p.bestArr, s.prestige.lifetimeArr, s.product.arr), formatDollars),
  ),
  pb("peakDollarsPerSec", "Peak $/min", "zap", "Grow user income", (p, s) =>
    pos(
      Math.max(p.peakDollarsPerSec, s.stats.peakDollarsPerSec, s.product.dollarsPerSec) *
        SEC_PER_MIN,
      (n) => `${formatDollars(n)}/min`,
    ),
  ),
  pb("mostBugsCaught", "Bugs Caught", "bug", "Catch review bugs", (p, s) =>
    pos(Math.max(p.mostBugsCaught, s.stats.bugsCaughtByReview), formatNumber),
  ),
  pb("longestCleanStreak", "Clean Sprint", "shield", "Ship bug-free PRs", (p, s) =>
    pos(
      Math.max(p.longestCleanStreak, s.stats.maxCleanShipStreak),
      (n) => `${formatNumber(n)} PRs`,
    ),
  ),
  pb("bestEagleEyeStreak", "Eagle Eye Streak", "eye", "Catch bugs in review", (p, s) =>
    pos(Math.max(p.bestEagleEyeStreak, s.stats.maxEagleEyeStreak), (n) => `${formatNumber(n)}x`),
  ),
  pb("longestLgtmStreak", "LGTM Streak", "check", "Chain LGTM clicks", (p, s) =>
    pos(Math.max(p.longestLgtmStreak, s.stats.maxLgtmStreak), (n) => `${formatNumber(n)}x`),
  ),
  pb("bestMttrSec", "Best MTTR", "bell", "Resolve an incident", (p) =>
    p.bestMttrSec !== null ? formatMttr(p.bestMttrSec) : null,
  ),
];

function mapSplit(
  act: ActNumber,
  label: string,
  key: PersonalBestKey,
  sec: number | null,
  fresh: ReadonlySet<PersonalBestKey>,
): ActSplitModel {
  return {
    act,
    label,
    value: sec !== null ? formatCountdown(sec) : "—",
    hasValue: sec !== null,
    isNew: fresh.has(key),
  };
}

/** Purely builds PB tiles, Act 1-3 splits, and Run History rows for rendering & unit tests. */
export function buildCareerStatsModel(
  records: CareerRecordsView,
  state: GameState,
  freshKeys?: ReadonlySet<PersonalBestKey>,
): CareerStatsModel {
  const p = records.personalBests;
  const fresh = freshKeys ?? new Set(records.unseenPbKeys);
  const pbTiles = PB_SPECS.map((spec): PbTileModel => {
    const val = spec.read(p, state);
    return {
      key: spec.key,
      label: spec.label,
      iconId: spec.iconId,
      value: val ?? "—",
      emptyHint: spec.emptyHint,
      hasValue: val !== null,
      isNew: fresh.has(spec.key),
    };
  });
  const actSplits = [
    mapSplit(1, "Act 1 · Bluefin", "fastestAct1Sec", p.fastestAct1Sec, fresh),
    mapSplit(2, "Act 2 · Mid-Level", "bestAct2Sec", p.bestAct2Sec, fresh),
    mapSplit(3, "Act 3 · Sprout", "bestAct3Sec", p.bestAct3Sec, fresh),
  ];
  const runHistory = records.runHistory.map((run): RunHistoryRowModel => ({
    endingId: run.endingId,
    endingLabel: run.endingId === "ending_review_true" ? "True Ending" : "LGTM Chaos",
    clearTime: formatCountdown(run.clearSec),
    arrText: formatDollars(run.lifetimeArr),
    ticketsText: formatNumber(run.careerTickets),
    incidentsText: formatNumber(run.incidents),
    reviewPctText: `${String(run.reviewPct)}%`,
    dateText: fmtDate(run.completedAtMs),
  }));
  return { pbTiles, actSplits, runHistory };
}
