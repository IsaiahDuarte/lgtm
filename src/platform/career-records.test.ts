import { describe, expect, it } from "vitest";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { arr, dollars, seconds } from "../core/units";
import {
  CAREER_RECORDS_KEY,
  createCareerRecordsStore,
  createEmptyCareerRecords,
  markPbsSeen,
  MAX_RUN_HISTORY,
  normalizeCareerRecords,
  recordRunProgress,
} from "./career-records";
import { createMemoryStorage } from "./storage";
import type { StorageLike } from "./storage";

function buildProgressedState(seed = 101): GameState {
  const base = createInitialState(seed);
  return {
    ...base,
    product: { ...base.product, arr: arr(4_200_000), dollarsPerSec: dollars(1250) },
    prestige: { ...base.prestige, lifetimeArr: arr(11_400_000) },
    stats: {
      ...base.stats,
      hunksAccepted: 100,
      hunksReviewed: 72,
      bugsCaughtByReview: 44,
      careerTicketsShipped: 64,
      incidentsSurvived: 5,
      maxCleanShipStreak: 16,
      maxEagleEyeStreak: 9,
      maxLgtmStreak: 22,
    },
    ending: {
      chosenEndingId: "ending_review_true",
      unlockedEndingIds: ["ending_review_true"],
      endlessUnlocked: true,
      endlessActive: false,
      reachedAtSec: seconds(9150),
    },
  };
}

describe("career records pure progress & PB tracking", () => {
  it("records all 11 personal bests, act splits, and unseen PB badges cleanly", () => {
    const empty = createEmptyCareerRecords();
    const state = buildProgressedState();

    const first = recordRunProgress(empty, state, {
      act1ClearSec: 1700,
      act2ClearSec: 4900,
      v1ClearSec: 9100,
      v1Incidents: 4,
      v1EndingId: "ending_review_true",
      peakDollarsPerSec: 1800,
      bestMttrSec: 11.5,
      completedAtMs: 1_700_000_000_000,
      recordCompletion: true,
    });

    expect(first.changed).toBe(true);
    expect(first.brokenPbs).toEqual([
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
    ]);
    expect(first.records.personalBests).toEqual({
      fastestAct1Sec: 1700,
      fastestV1Sec: 9100,
      bestArr: 11_400_000,
      peakDollarsPerSec: 1800,
      mostBugsCaught: 44,
      longestCleanStreak: 16,
      bestEagleEyeStreak: 9,
      longestLgtmStreak: 22,
      bestMttrSec: 11.5,
      bestAct2Sec: 3200,
      bestAct3Sec: 4200,
    });
    expect(first.records.unseenPbKeys).toHaveLength(11);
    expect(first.records.runHistory).toEqual([
      {
        endingId: "ending_review_true",
        clearSec: 9100,
        lifetimeArr: 11_400_000,
        careerTickets: 64,
        incidents: 4,
        reviewPct: 72,
        completedAtMs: 1_700_000_000_000,
      },
    ]);
  });

  it("never regresses existing PBs and returns changed:false on slower/lower snapshots", () => {
    const state = buildProgressedState();
    const seeded = recordRunProgress(createEmptyCareerRecords(), state, {
      act1ClearSec: 1600,
      act2ClearSec: 4700,
      v1ClearSec: 8800,
      bestMttrSec: 10,
      peakDollarsPerSec: 2000,
    }).records;
    const seen = markPbsSeen(seeded);
    expect(seen.unseenPbKeys).toEqual([]);

    const slower = recordRunProgress(seen, createInitialState(7), {
      act1ClearSec: 1900,
      act2ClearSec: 5500,
      v1ClearSec: 9900,
      bestMttrSec: 25,
      peakDollarsPerSec: 500,
    });
    expect(slower.changed).toBe(false);
    expect(slower.brokenPbs).toEqual([]);
    expect(slower.records).toBe(seen);

    const improved = recordRunProgress(seen, state, {
      act1ClearSec: 1500,
      bestMttrSec: 8.2,
    });
    expect(improved.changed).toBe(true);
    expect(improved.brokenPbs).toEqual(["fastestAct1Sec", "bestMttrSec"]);
    expect(improved.records.personalBests.fastestAct1Sec).toBe(1500);
    expect(improved.records.personalBests.bestMttrSec).toBe(8.2);
    expect(improved.records.personalBests.fastestV1Sec).toBe(8800);
    expect(improved.records.unseenPbKeys).toEqual(["fastestAct1Sec", "bestMttrSec"]);
  });

  it("reads Stage 1A milestone fields directly from state.stats when milestones arg is omitted", () => {
    const base = buildProgressedState();
    const stateWithStage1AStats: GameState = {
      ...base,
      stats: Object.assign({}, base.stats, {
        act1ClearSec: 1650,
        act2ClearSec: 4850,
        v1ClearSec: 8950,
        v1Incidents: 3,
        v1EndingId: "ending_lgtm_chaos",
        peakDollarsPerSec: 2500,
        bestMttrSec: 9.4,
      }),
    };

    const res = recordRunProgress(createEmptyCareerRecords(), stateWithStage1AStats);
    expect(res.records.personalBests.fastestAct1Sec).toBe(1650);
    expect(res.records.personalBests.bestAct2Sec).toBe(3200);
    expect(res.records.personalBests.bestAct3Sec).toBe(4100);
    expect(res.records.personalBests.fastestV1Sec).toBe(8950);
    expect(res.records.personalBests.peakDollarsPerSec).toBe(2500);
    expect(res.records.personalBests.bestMttrSec).toBe(9.4);
  });

  it("caps completed run history at 12 newest entries", () => {
    const state = buildProgressedState();
    let records = createEmptyCareerRecords();
    for (let i = 1; i <= 15; i += 1) {
      records = recordRunProgress(records, state, {
        v1ClearSec: 9000 + i,
        v1EndingId: i % 2 === 0 ? "ending_lgtm_chaos" : "ending_review_true",
        completedAtMs: i * 1000,
        recordCompletion: true,
      }).records;
    }
    expect(records.runHistory).toHaveLength(MAX_RUN_HISTORY);
    expect(records.runHistory[0]?.completedAtMs).toBe(15_000);
    expect(records.runHistory[MAX_RUN_HISTORY - 1]?.completedAtMs).toBe(4_000);
  });
});

describe("career records normalization & cross-slot persistence", () => {
  it("clamps corrupt or out-of-range fields safely", () => {
    const normalized = normalizeCareerRecords({
      version: 99,
      personalBests: {
        fastestAct1Sec: -50,
        fastestV1Sec: Number.NaN,
        bestArr: -10,
        peakDollarsPerSec: Infinity,
        mostBugsCaught: 19.9,
        longestCleanStreak: "bad",
        bestEagleEyeStreak: 4,
        longestLgtmStreak: 12,
        bestMttrSec: 0,
        bestAct2Sec: 2800,
        bestAct3Sec: 3900,
      },
      unseenPbKeys: ["bestArr", "not_a_key", "bestArr"],
      runHistory: [
        {
          endingId: "ending_review_true",
          clearSec: 9000,
          lifetimeArr: 1e7,
          careerTickets: 60.8,
          incidents: -3,
          reviewPct: 145,
          completedAtMs: 5000,
        },
        { endingId: "invalid_ending", clearSec: 9000 },
        { endingId: "ending_lgtm_chaos", clearSec: 0 },
      ],
    });

    expect(normalized.personalBests).toEqual({
      fastestAct1Sec: null,
      fastestV1Sec: null,
      bestArr: 0,
      peakDollarsPerSec: 0,
      mostBugsCaught: 19,
      longestCleanStreak: 0,
      bestEagleEyeStreak: 4,
      longestLgtmStreak: 12,
      bestMttrSec: null,
      bestAct2Sec: 2800,
      bestAct3Sec: 3900,
    });
    expect(normalized.unseenPbKeys).toEqual(["bestArr"]);
    expect(normalized.runHistory).toEqual([
      {
        endingId: "ending_review_true",
        clearSec: 9000,
        lifetimeArr: 1e7,
        careerTickets: 60,
        incidents: 0,
        reviewPct: 100,
        completedAtMs: 5000,
      },
    ]);
  });

  it("persists under lgtm:career:v1 and degrades gracefully on storage errors", () => {
    const memory = createMemoryStorage();
    const store = createCareerRecordsStore({ storage: memory });
    expect(store.read()).toEqual(createEmptyCareerRecords());

    const progressed = recordRunProgress(createEmptyCareerRecords(), buildProgressedState(), {
      act1ClearSec: 1710,
    }).records;
    const saved = store.write(progressed);
    expect(saved.ok).toBe(true);
    expect(memory.getItem(CAREER_RECORDS_KEY)).not.toBeNull();
    expect(store.read()).toEqual(progressed);

    memory.setItem(CAREER_RECORDS_KEY, "{broken");
    expect(store.read()).toEqual(createEmptyCareerRecords());

    const cleared = store.clear();
    expect(cleared.ok).toBe(true);
    expect(memory.getItem(CAREER_RECORDS_KEY)).toBeNull();

    const unavailable = createCareerRecordsStore({ storage: null });
    expect(unavailable.read()).toEqual(createEmptyCareerRecords());
    const writeErr = unavailable.write(progressed);
    expect(writeErr.ok).toBe(false);
    if (!writeErr.ok) expect(writeErr.error.kind).toBe("storage_unavailable");

    const quotaErr = new Error("quota");
    quotaErr.name = "QuotaExceededError";
    const failing: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw quotaErr;
      },
      removeItem: () => {
        throw new Error("boom");
      },
    };
    const failingStore = createCareerRecordsStore({ storage: failing });
    const qRes = failingStore.write(progressed);
    expect(qRes.ok).toBe(false);
    if (!qRes.ok) expect(qRes.error.kind).toBe("quota_exceeded");
    const cRes = failingStore.clear();
    expect(cRes.ok).toBe(false);
    if (!cRes.ok) expect(cRes.error.kind).toBe("io_error");
  });
});
