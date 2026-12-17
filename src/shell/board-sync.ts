/**
 * Background leaderboard sync scheduler (`src/shell/board-sync.ts`), modeled on Haul's
 * `createBoardSync`: syncs 20s after boot, every 10 min when scores change, on Career open
 * (`sync(true)`), and on endings/act clears. Skips all submits when `debugUsed` is true.
 */
import type { Result } from "../core/assert";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import type {
  BoardRanksMap,
  LeaderboardClient,
  LeaderboardError,
  LeaderboardId,
  LeaderboardScores,
  SubmitResponse,
} from "../platform/leaderboard";

export const BOOT_SYNC_DELAY_MS = 20_000;
export const PERIODIC_SYNC_INTERVAL_MS = 10 * 60 * 1000;
export const MIN_AUTO_SYNC_GAP_MS = 20_000;
const TOP_CLIMB_RANK = 10;
const ACT1_FAST_MIN_SEC = 300;
const V1_FAST_MIN_SEC = 1800;
const FAST_TIME_MAX_SEC = 1e7;
const FAST_TIME_SLACK_SEC = 120;

const BOARD_LABELS: Readonly<Record<LeaderboardId, string>> = {
  arr: "Career ARR",
  act1_fast: "Fastest Act 1",
  v1_fast: "Fastest V1",
  bugs: "Eagle Eye",
};

const BOARD_IDS: readonly LeaderboardId[] = ["arr", "act1_fast", "v1_fast", "bugs"];

export interface BoardClimbNotice {
  readonly board: LeaderboardId;
  readonly label: string;
  readonly rank: number;
  readonly message: string;
}

export interface BoardSyncTimers {
  /** Schedules a one-shot callback and returns its cancel function. */
  readonly setTimeout: (fn: () => void, ms: number) => () => void;
  /** Schedules a recurring callback and returns its cancel function. */
  readonly setInterval: (fn: () => void, ms: number) => () => void;
}

export interface BoardSyncOptions {
  readonly client: LeaderboardClient;
  readonly getState: () => GameState;
  readonly debugUsed?: boolean | undefined;
  readonly nowMs?: (() => number) | undefined;
  readonly timers?: BoardSyncTimers | undefined;
  readonly onClimb?: ((notice: BoardClimbNotice) => void) | undefined;
}

export interface BoardSync {
  start(): void;
  stop(): void;
  onEvents(events: readonly DomainEvent[]): void;
  sync(force?: boolean): Promise<Result<SubmitResponse, LeaderboardError> | null>;
  ranks(): BoardRanksMap | null;
  setRanks(ranks: BoardRanksMap | null): void;
  onSync(listener: (res: SubmitResponse) => void): () => void;
  currentScores(): LeaderboardScores;
}

function validFastSec(
  raw: number | null | undefined,
  minSec: number,
  playSeconds: number,
): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  const sec = Math.round(raw);
  if (sec < minSec || sec > FAST_TIME_MAX_SEC || sec > playSeconds + FAST_TIME_SLACK_SEC) {
    return null;
  }
  return sec;
}

/**
 * Extracts coherent current-slot scores from GameState matching server anti-cheat invariants.
 * The Worker maintains monotonic best-ever (MAX/MIN) across submits, so never mix cross-slot PBs.
 */
export function extractLeaderboardScores(
  state: GameState,
  extraDebugUsed = false,
): LeaderboardScores {
  const playSeconds = Math.floor(Math.max(0, state.stats.activeTimeSec, state.clock.elapsedSec));
  const lifetimeArr = Math.floor(Math.max(0, state.prestige.lifetimeArr, state.product.arr));
  const careerTickets = Math.floor(
    Math.max(0, state.stats.careerTicketsShipped, state.stats.ticketsShipped),
  );
  const bugsCaught = Math.floor(Math.max(0, state.stats.bugsCaughtByReview));
  const cleanStreak = Math.min(
    careerTickets,
    Math.floor(Math.max(0, state.stats.maxCleanShipStreak)),
  );
  const v1Fast = validFastSec(state.stats.v1ClearSec, V1_FAST_MIN_SEC, playSeconds);
  const rawAct1 = validFastSec(state.stats.act1ClearSec, ACT1_FAST_MIN_SEC, playSeconds);
  const act1Fast = rawAct1 !== null && (v1Fast === null || rawAct1 < v1Fast) ? rawAct1 : null;
  const v1EndingId =
    v1Fast !== null ? (state.stats.v1EndingId ?? state.ending?.chosenEndingId ?? null) : null;
  return {
    lifetimeArr,
    careerTickets,
    act1Fast,
    v1Fast,
    v1Incidents: v1Fast !== null ? state.stats.v1Incidents : null,
    v1EndingId,
    bugsCaught,
    cleanStreak,
    playSeconds,
    debugUsed: state.stats.debugUsed || extraDebugUsed,
  };
}

function scoreSignature(s: LeaderboardScores): string {
  return [
    s.lifetimeArr,
    s.careerTickets,
    s.act1Fast ?? "",
    s.v1Fast ?? "",
    s.bugsCaught,
    s.cleanStreak,
  ].join("|");
}

function detectTopClimb(prev: BoardRanksMap | null, next: BoardRanksMap): BoardClimbNotice | null {
  if (prev === null) return null;
  let best: { readonly board: LeaderboardId; readonly rank: number } | null = null;
  for (const board of BOARD_IDS) {
    const oldRank = prev[board].rank;
    const newRank = next[board].rank;
    if (newRank === null || newRank > TOP_CLIMB_RANK) continue;
    if (oldRank !== null && newRank >= oldRank) continue;
    if (best === null || newRank < best.rank) best = { board, rank: newRank };
  }
  if (best === null) return null;
  const label = BOARD_LABELS[best.board];
  const message =
    best.rank === 1
      ? `You're #1 on the leaderboard: ${label}!`
      : `Leaderboard: up to #${String(best.rank)} in ${label}!`;
  return { board: best.board, label, rank: best.rank, message };
}

const DEFAULT_TIMERS: BoardSyncTimers = {
  setTimeout(fn, ms) {
    const id = globalThis.setTimeout(fn, ms);
    return () => {
      globalThis.clearTimeout(id);
    };
  },
  setInterval(fn, ms) {
    const id = globalThis.setInterval(fn, ms);
    return () => {
      globalThis.clearInterval(id);
    };
  },
};

class BoardSyncController implements BoardSync {
  private readonly nowMs: () => number;
  private readonly timers: BoardSyncTimers;
  private readonly extraDebug: boolean;
  private readonly listeners = new Set<(res: SubmitResponse) => void>();
  private lastKey = "";
  private lastAttemptAt = 0;
  private inFlight: Promise<Result<SubmitResponse, LeaderboardError>> | null = null;
  private currentRanks: BoardRanksMap | null;
  private cancelBoot: (() => void) | null = null;
  private cancelPeriodic: (() => void) | null = null;

  constructor(private readonly options: BoardSyncOptions) {
    this.nowMs = options.nowMs ?? (() => Date.now());
    this.timers = options.timers ?? DEFAULT_TIMERS;
    this.extraDebug = options.debugUsed === true;
    this.currentRanks = options.client.getIdentity()?.ranks ?? null;
  }

  currentScores(): LeaderboardScores {
    return extractLeaderboardScores(this.options.getState(), this.extraDebug);
  }

  sync(force = false): Promise<Result<SubmitResponse, LeaderboardError> | null> {
    if (this.options.client.getIdentity() === null) return Promise.resolve(null);
    if (this.inFlight !== null) return this.inFlight;
    const scores = this.currentScores();
    if (scores.debugUsed === true) return Promise.resolve(null);
    const key = scoreSignature(scores);
    const now = this.nowMs();
    if (!force && (key === this.lastKey || now - this.lastAttemptAt < MIN_AUTO_SYNC_GAP_MS)) {
      return Promise.resolve(null);
    }
    this.lastAttemptAt = now;
    const promise = this.options.client.submitScores(scores).then((res) => {
      this.inFlight = null;
      if (res.ok) this.handleSuccess(key, res.value);
      return res;
    });
    this.inFlight = promise;
    return promise;
  }

  start(): void {
    this.stop();
    this.cancelBoot = this.timers.setTimeout(() => {
      this.cancelBoot = null;
      void this.sync(false);
    }, BOOT_SYNC_DELAY_MS);
    this.cancelPeriodic = this.timers.setInterval(() => {
      void this.sync(false);
    }, PERIODIC_SYNC_INTERVAL_MS);
  }

  stop(): void {
    this.cancelBoot?.();
    this.cancelPeriodic?.();
    this.cancelBoot = null;
    this.cancelPeriodic = null;
  }

  onEvents(events: readonly DomainEvent[]): void {
    if (events.some((ev) => ev.type === "EndingReached" || ev.type === "ActAdvanced")) {
      void this.sync(true);
    }
  }

  ranks(): BoardRanksMap | null {
    return this.currentRanks;
  }

  setRanks(ranks: BoardRanksMap | null): void {
    this.currentRanks = ranks;
    if (ranks !== null) this.options.client.keepRanks(ranks);
  }

  onSync(listener: (res: SubmitResponse) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private handleSuccess(key: string, value: SubmitResponse): void {
    this.lastKey = key;
    if (value.ranks !== null) {
      const climb = detectTopClimb(this.currentRanks, value.ranks);
      this.currentRanks = value.ranks;
      if (climb !== null) this.options.onClimb?.(climb);
    }
    for (const listener of this.listeners) listener(value);
  }
}

/** Creates the background global leaderboard sync scheduler. */
export function createBoardSync(options: BoardSyncOptions): BoardSync {
  return new BoardSyncController(options);
}
