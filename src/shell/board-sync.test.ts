import { describe, expect, it, vi } from "vitest";
import { ok } from "../core/assert";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { arr, seconds } from "../core/units";
import type {
  BoardIdentity,
  BoardRanksMap,
  LeaderboardClient,
  SubmitResponse,
} from "../platform/leaderboard";
import {
  BOOT_SYNC_DELAY_MS,
  createBoardSync,
  extractLeaderboardScores,
  PERIODIC_SYNC_INTERVAL_MS,
} from "./board-sync";
import type { BoardSyncTimers } from "./board-sync";

function makeRanks(arrRank: number | null): BoardRanksMap {
  return {
    arr: { rank: arrRank, total: 100 },
    act1_fast: { rank: null, total: 50 },
    v1_fast: { rank: null, total: 20 },
    bugs: { rank: 15, total: 80 },
  };
}

function makeFakeClient(
  identity: BoardIdentity | null,
  submitRes: SubmitResponse = { name: "Priya", changed: true, ranks: makeRanks(4) },
): { readonly client: LeaderboardClient; readonly submitSpy: ReturnType<typeof vi.fn> } {
  let id = identity;
  const submitSpy = vi.fn(() => Promise.resolve(ok(submitRes)));
  const client: LeaderboardClient = {
    apiBaseUrl: "https://lgtm-api.onlyadmins.net",
    storageKey: "lgtm:board:v1",
    getIdentity: () => id,
    keepRanks: (ranks) => {
      if (id) id = { ...id, ranks };
    },
    fetchBoard: () => Promise.resolve(ok({ board: "arr", rows: [], me: null, total: 0 })),
    join: () => Promise.resolve(ok(submitRes)),
    rename: () => Promise.resolve(ok(submitRes)),
    submitScores: submitSpy,
    leave: () => {
      id = null;
      return Promise.resolve(ok(undefined));
    },
  };
  return { client, submitSpy };
}

describe("board-sync", () => {
  it("extracts coherent current-slot scores matching server anti-cheat invariants", () => {
    const base = createInitialState(5);
    const state: GameState = {
      ...base,
      clock: { ...base.clock, elapsedSec: seconds(9100) },
      prestige: { ...base.prestige, lifetimeArr: arr(250_000) },
      stats: {
        ...base.stats,
        careerTicketsShipped: 18,
        bugsCaughtByReview: 22,
        maxCleanShipStreak: 25,
        act1ClearSec: seconds(1600),
        v1ClearSec: seconds(9050),
        v1Incidents: 4,
        v1EndingId: "ending_review_true",
      },
    };
    const scores = extractLeaderboardScores(state);
    expect(scores.lifetimeArr).toBe(250_000);
    expect(scores.act1Fast).toBe(1600);
    expect(scores.v1Fast).toBe(9050);
    expect(scores.v1Incidents).toBe(4);
    expect(scores.v1EndingId).toBe("ending_review_true");
    expect(scores.bugsCaught).toBe(22);
    expect(scores.cleanStreak).toBe(18);
    expect(scores.playSeconds).toBe(9100);
    expect(scores.debugUsed).toBe(false);
  });

  it("keeps a fresh Slot 2 payload plausible and drops sub-floor or inverted clear times", () => {
    const base = createInitialState(8);
    const freshSlot2: GameState = {
      ...base,
      clock: { ...base.clock, elapsedSec: seconds(20) },
      stats: {
        ...base.stats,
        act1ClearSec: seconds(120),
        v1ClearSec: seconds(1700),
        maxCleanShipStreak: 5,
      },
    };
    const scores = extractLeaderboardScores(freshSlot2);
    expect(scores.playSeconds).toBe(20);
    expect(scores.lifetimeArr).toBe(0);
    expect(scores.careerTickets).toBe(0);
    expect(scores.cleanStreak).toBe(0);
    expect(scores.act1Fast).toBeNull();
    expect(scores.v1Fast).toBeNull();
    expect(scores.v1Incidents).toBeNull();
    expect(scores.v1EndingId).toBeNull();
  });

  it("skips sync when debugUsed is true or player has not joined", async () => {
    const base = createInitialState(1);
    const identity: BoardIdentity = {
      id: "a".repeat(32),
      secret: "b".repeat(64),
      name: "Dev",
      ranks: makeRanks(12),
    };
    const { client, submitSpy } = makeFakeClient(identity);
    const debugState: GameState = { ...base, stats: { ...base.stats, debugUsed: true } };
    const syncDebug = createBoardSync({ client, getState: () => debugState });
    expect(await syncDebug.sync(true)).toBeNull();
    expect(submitSpy).not.toHaveBeenCalled();

    const { client: anonClient, submitSpy: anonSpy } = makeFakeClient(null);
    const syncAnon = createBoardSync({ client: anonClient, getState: () => base });
    expect(await syncAnon.sync(true)).toBeNull();
    expect(anonSpy).not.toHaveBeenCalled();
  });

  it("schedules 20s boot sync, 10m periodic sync, ending sync, and emits top-10 climb notices", async () => {
    let now = 100_000;
    const base = createInitialState(2);
    let state: GameState = { ...base, prestige: { ...base.prestige, lifetimeArr: arr(50_000) } };
    const identity: BoardIdentity = {
      id: "a".repeat(32),
      secret: "b".repeat(64),
      name: "Priya",
      ranks: makeRanks(12),
    };
    const { client, submitSpy } = makeFakeClient(identity, {
      name: "Priya",
      changed: true,
      ranks: makeRanks(3),
    });

    const scheduled: {
      boot: (() => void) | null;
      bootDelay: number;
      periodic: (() => void) | null;
      periodicDelay: number;
    } = { boot: null, bootDelay: 0, periodic: null, periodicDelay: 0 };
    const cancelBoot = vi.fn();
    const cancelPeriodic = vi.fn();
    const timers: BoardSyncTimers = {
      setTimeout: (fn, ms) => {
        scheduled.boot = fn;
        scheduled.bootDelay = ms;
        return cancelBoot;
      },
      setInterval: (fn, ms) => {
        scheduled.periodic = fn;
        scheduled.periodicDelay = ms;
        return cancelPeriodic;
      },
    };

    const climbs: string[] = [];
    const sync = createBoardSync({
      client,
      getState: () => state,
      nowMs: () => now,
      timers,
      onClimb: (n) => climbs.push(n.message),
    });

    sync.start();
    expect(scheduled.bootDelay).toBe(BOOT_SYNC_DELAY_MS);
    expect(scheduled.periodicDelay).toBe(PERIODIC_SYNC_INTERVAL_MS);

    // Boot timer fires and submits initial scores -> climbs from #12 to #3
    scheduled.boot?.();
    await Promise.resolve();
    expect(submitSpy).toHaveBeenCalledTimes(1);
    expect(climbs).toEqual(["Leaderboard: up to #3 in Career ARR!"]);

    // Periodic timer with unchanged scores does NOT resubmit
    now += PERIODIC_SYNC_INTERVAL_MS;
    scheduled.periodic?.();
    await Promise.resolve();
    expect(submitSpy).toHaveBeenCalledTimes(1);

    // Score changes -> periodic sync submits
    state = { ...state, prestige: { ...state.prestige, lifetimeArr: arr(90_000) } };
    scheduled.periodic?.();
    await Promise.resolve();
    expect(submitSpy).toHaveBeenCalledTimes(2);

    // EndingReached forces an immediate sync
    sync.onEvents([{ type: "EndingReached", endingId: "ending_review_true" }]);
    await Promise.resolve();
    expect(submitSpy).toHaveBeenCalledTimes(3);

    sync.stop();
  });
});
