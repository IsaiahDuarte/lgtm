import { describe, expect, it } from "vitest";
import { V1_ACHIEVEMENTS } from "../core/content/act23/achievements";
import { ALL_MODELS } from "../core/content/catalog";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { arr, dollars, seconds, users } from "../core/units";
import { BADGE_META, BADGE_SHELVES, getBadgeMeta } from "./badge-icons";
import { leaderboardErrorText, validateBoardHandle } from "./career-leaders";
import { buildBadgesOverview, buildEndingsOverview, computeBadgeProgress } from "./career-model";
import { buildCareerStatsModel, EMPTY_CAREER_RECORDS, formatMttr } from "./career-stats";
import type { CareerRecordsView } from "./career-stats";

const base = createInitialState(11);

describe("badge-icons & career-model shelves", () => {
  it("maps every V1 achievement to a sprite icon and concrete unlock tip", () => {
    expect(Object.keys(BADGE_META)).toHaveLength(V1_ACHIEVEMENTS.length);
    for (const ach of V1_ACHIEVEMENTS) {
      const meta = getBadgeMeta(ach.id);
      expect(meta.iconId.length).toBeGreaterThan(0);
      expect(meta.tip.length).toBeGreaterThan(10);
    }
  });

  it("groups all 30 badges into the 5 visual shelves with accurate summary", () => {
    const state: GameState = {
      ...base,
      achievements: ["button_is_blue", "read_the_diff", "first_postmortem"],
    };
    const unseen = new Set(["read_the_diff"]);
    const overview = buildBadgesOverview(state, unseen);
    expect(overview.shelves).toHaveLength(BADGE_SHELVES.length);
    expect(overview.totalCount).toBe(30);
    expect(overview.unlockedCount).toBe(3);
    expect(overview.pct).toBe(10);
    expect(overview.summaryText).toBe("3 / 30 badges · 10%");
    const reviewShelf = overview.shelves.find((s) => s.category === "review");
    const readDiff = reviewShelf?.badges.find((b) => b.id === "read_the_diff");
    expect(readDiff?.isNew).toBe(true);
    expect(readDiff?.unlocked).toBe(true);
  });

  it("masks locked secret badges and reveals them once unlocked", () => {
    const locked = buildBadgesOverview(base)
      .shelves.flatMap((s) => s.badges)
      .filter((b) => b.isSecret);
    expect(locked.map((b) => b.id)).toEqual(["keyboard_cat", "rm_rf_survivor"]);
    for (const tile of locked) {
      expect(tile.isMasked).toBe(true);
      expect(tile.title).toBe("Secret badge");
    }

    const revealed = buildBadgesOverview({ ...base, achievements: ["keyboard_cat"] })
      .shelves.flatMap((s) => s.badges)
      .find((b) => b.id === "keyboard_cat");
    expect(revealed?.isMasked).toBe(false);
    expect(revealed?.title).toBe("asdfjkl;");
  });

  it("computes live clamped progress across stats, models, bosses, users, and lifetime ARR", () => {
    const state: GameState = {
      ...base,
      stats: { ...base.stats, hunksLgtmed: 42, maxCleanShipStreak: 3 },
      model: { ...base.model, unlockedModelIds: ALL_MODELS.slice(0, 3).map((m) => m.id) },
      defeatedBossIds: ["act1_big_migration", "act1_quarter_end_demo"],
      product: { ...base.product, users: users(12500) },
      prestige: { ...base.prestige, lifetimeArr: arr(250_000) },
    };
    expect(computeBadgeProgress(state, { kind: "hunks_lgtmed", count: 250 }).text).toBe("42/250");
    expect(computeBadgeProgress(state, { kind: "zero_bug_sprint", ticketsInRow: 5 }).text).toBe(
      "3/5",
    );
    expect(computeBadgeProgress(state, { kind: "all_models_unlocked" }).text).toBe("3/6");
    expect(computeBadgeProgress(state, { kind: "all_bosses_defeated" }).text).toBe("2/6");
    expect(computeBadgeProgress(state, { kind: "users_reached", count: users(50000) }).text).toBe(
      "12.5K/50.0K",
    );
    expect(
      computeBadgeProgress(state, { kind: "lifetime_arr_reached", amount: arr(1_000_000) }).text,
    ).toBe("$250K/$1.00M");
  });
});

describe("career-stats & endings models", () => {
  it("builds 9 PB tiles with NEW badges, Act 1-3 splits, and Run History rows", () => {
    const records: CareerRecordsView = {
      ...EMPTY_CAREER_RECORDS,
      personalBests: {
        fastestAct1Sec: 1500,
        fastestV1Sec: 8400,
        bestArr: 12_000_000,
        peakDollarsPerSec: 2500,
        mostBugsCaught: 48,
        longestCleanStreak: 14,
        bestEagleEyeStreak: 12,
        longestLgtmStreak: 64,
        bestMttrSec: 9.4,
        bestAct2Sec: 3200,
        bestAct3Sec: 3700,
      },
      unseenPbKeys: ["fastestAct1Sec", "bestMttrSec"],
      runHistory: [
        {
          endingId: "ending_review_true",
          clearSec: 8400,
          lifetimeArr: 12_000_000,
          careerTickets: 64,
          incidents: 4,
          reviewPct: 68,
          completedAtMs: Date.UTC(2026, 3, 15),
        },
      ],
    };
    const model = buildCareerStatsModel(records, {
      ...base,
      product: { ...base.product, dollarsPerSec: dollars(100) },
    });
    expect(model.pbTiles).toHaveLength(9);
    expect(model.pbTiles[0]?.isNew).toBe(true);
    expect(model.pbTiles[0]?.value).toBe("25:00");
    expect(model.pbTiles[8]?.value).toBe("9.4s");
    expect(model.actSplits.map((s) => s.value)).toEqual(["25:00", "53:20", "1:01:40"]);
    expect(model.runHistory[0]?.endingLabel).toBe("True Ending");
    expect(model.runHistory[0]?.reviewPctText).toBe("68%");
    expect(formatMttr(75)).toBe("1:15");
  });

  it("summarizes unlocked V1 endings and Endless Mode eligibility", () => {
    const withEnding: GameState = {
      ...base,
      ending: {
        chosenEndingId: "ending_review_true",
        unlockedEndingIds: ["ending_review_true"],
        endlessUnlocked: true,
        endlessActive: false,
        reachedAtSec: seconds(9000),
      },
    };
    const overview = buildEndingsOverview(withEnding);
    expect(overview.unlockedCount).toBe(1);
    expect(overview.endlessUnlocked).toBe(true);
    expect(overview.cards.find((c) => c.id === "ending_review_true")?.unlocked).toBe(true);
    expect(overview.cards.find((c) => c.id === "ending_lgtm_chaos")?.unlocked).toBe(false);
    expect(overview.cards.find((c) => c.id === "ending_lgtm_chaos")?.lockedHint).toBe(
      "Play again & choose the other path",
    );
    expect(buildEndingsOverview(base).cards[0]?.lockedHint).toMatch(/Reach Act 3/);
  });

  it("validates leaderboard handles and formats known error codes", () => {
    expect(validateBoardHandle("  Priya_Dev  ")).toBe("Priya_Dev");
    expect(validateBoardHandle("ab")).toBeNull();
    expect(validateBoardHandle("bad!name")).toBeNull();
    expect(leaderboardErrorText("debug_run")).toMatch(/Debug/);
    expect(leaderboardErrorText("unknown_code")).toMatch(/Something went wrong/);
  });
});
