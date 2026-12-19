import { describe, expect, it } from "vitest";
import { V1_ACHIEVEMENTS } from "../content/act23/achievements";
import { ACT_BOSSES } from "../content/act23/bosses-endings";
import type { AchievementCondition } from "../content/act23/schemas-act23";
import { ALL_MODELS, ALL_UPGRADES } from "../content/catalog";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { arr, ratio, seconds, users } from "../units";
import { evaluateAchievements, isAchievementConditionMet } from "./achievements";

function makeMaxedAchievementState(): GameState {
  const base = createInitialState(77);
  const allPractices: Record<string, number> = {};
  for (const upg of ALL_UPGRADES) {
    if (upg.category === "practices") allPractices[upg.id] = 1;
  }
  return {
    ...base,
    clock: { ...base.clock, act: 3, careerLevel: "senior" },
    product: { ...base.product, users: users(60000) },
    prestige: { lifetimeArr: arr(2_000_000), hops: 1, perks: ["signing_bonus"] },
    model: {
      ...base.model,
      activeModelId: "quill-swarm",
      availableModelIds: ALL_MODELS.map((m) => m.id),
      unlockedModelIds: ALL_MODELS.map((m) => m.id),
    },
    upgrades: { ...base.upgrades, practices: allPractices },
    defeatedBossIds: ACT_BOSSES.map((b) => b.id),
    swarmLaneCount: 8,
    ending: {
      chosenEndingId: "ending_review_true",
      unlockedEndingIds: ["ending_lgtm_chaos", "ending_review_true"],
      endlessUnlocked: true,
      endlessActive: true,
      reachedAtSec: seconds(9000),
    },
    stats: {
      ...base.stats,
      ticketsShipped: 20,
      careerTicketsShipped: 60,
      hunksLgtmed: 3000,
      maxLgtmStreak: 60,
      bugsCaughtByReview: 25,
      maxEagleEyeStreak: 12,
      maxCleanShipStreak: 8,
      buggyPrsShippedUnreviewed: 2,
      incidentsSurvived: 30,
      achievedIncidentTiers: ["S", "A", "B"],
      fridayDeploysShipped: 3,
      yoloHunksAccepted: 600,
      rmRfSurvived: 2,
      leakedKeysRotated: 2,
      mergeConflictsResolved: 20,
      flowStatesTriggered: 25,
      goldenPromptsTapped: 20,
      offlineCatchupsClaimed: 2,
      catWalkedKeyboard: 1,
      thePrOpened: true,
    },
  };
}

describe("V1 30-achievement evaluator", () => {
  it("evaluates none unlocked on a fresh initial state and all 30 unlocked when conditions are met", () => {
    const initial = createInitialState(1);
    expect(evaluateAchievements(initial)).toEqual({ state: initial, events: [] });

    const maxed = makeMaxedAchievementState();
    const res = evaluateAchievements(maxed);
    expect(res.state.achievements).toHaveLength(30);
    expect(res.events).toHaveLength(30);
    for (const ach of V1_ACHIEVEMENTS) {
      expect(res.state.achievements).toContain(ach.id);
      expect(
        res.events.some((e) => e.type === "AchievementUnlocked" && e.achievementId === ach.id),
      ).toBe(true);
    }

    // Re-evaluating is idempotent and emits no duplicate events
    const second = evaluateAchievements(res.state);
    expect(second.events).toEqual([]);
    expect(second.state.achievements).toHaveLength(30);
  });

  it("evaluates every AchievementCondition variant including both_endings_reached", () => {
    const initial = createInitialState(2);
    const maxed = makeMaxedAchievementState();
    const conditions: readonly AchievementCondition[] = [
      ...V1_ACHIEVEMENTS.map((a) => a.condition),
      { kind: "both_endings_reached" },
    ];
    for (const condition of conditions) {
      expect(isAchievementConditionMet(initial, condition)).toBe(false);
      expect(isAchievementConditionMet(maxed, condition)).toBe(true);
    }

    // Single ending does not satisfy both_endings_reached
    const singleEnding: GameState = {
      ...maxed,
      ending: {
        chosenEndingId: "ending_lgtm_chaos",
        unlockedEndingIds: ["ending_lgtm_chaos"],
        endlessUnlocked: true,
        endlessActive: false,
        reachedAtSec: seconds(5000),
      },
    };
    expect(isAchievementConditionMet(singleEnding, { kind: "both_endings_reached" })).toBe(false);
    expect(
      isAchievementConditionMet(singleEnding, {
        kind: "ending_reached",
        endingId: "ending_lgtm_chaos",
      }),
    ).toBe(true);
    expect(
      isAchievementConditionMet(singleEnding, {
        kind: "ending_reached",
        endingId: "ending_review_true",
      }),
    ).toBe(false);
  });

  it("earns keyboard_cat and all 6 bosses via real step() commands so all 30/30 achievements unlock", () => {
    const maxed = makeMaxedAchievementState();
    const withoutCatAndBosses: GameState = {
      ...maxed,
      clock: { ...maxed.clock, act: 1, careerLevel: "junior" },
      upgrades: { ...maxed.upgrades, skills: { swarm_lanes: 6 } },
      defeatedBossIds: ACT_BOSSES.filter((b) => b.id !== "act1_big_migration").map((b) => b.id),
      sprint: { ...maxed.sprint, activeTicketId: "t-14-sso-login" },
      editor: {
        ...maxed.editor,
        hunks: [
          {
            id: "h-cat-ach",
            laneIndex: 0,
            ticketId: "t-14-sso-login",
            templateId: "ht-1",
            filePath: "src/sso.ts",
            lines: [{ lineNumber: 1, kind: "add", text: "const sso = true;" }],
            status: "pending",
            streamProgress: ratio(1),
            bug: null,
            reviewedByPlayer: false,
            createdAtSec: seconds(10),
          },
        ],
      },
      stats: { ...maxed.stats, catWalkedKeyboard: 0 },
    };

    let current = withoutCatAndBosses;
    for (let seed = 1; seed <= 400; seed += 1) {
      const res = step(
        { ...current, rng: createInitialState(seed).rng },
        { type: "Tick", dt: seconds(10) },
      );
      if (res.state.stats.catWalkedKeyboard > 0) {
        current = res.state;
        break;
      }
    }
    expect(current.achievements).toContain("keyboard_cat");

    const bossStart = step(current, { type: "StartBoss", bossId: "act1_big_migration" });
    current = bossStart.state;
    const target = current.boss?.target ?? 4;
    for (let i = 0; i < target; i += 1) {
      current = step(current, { type: "TriggerBossAction" }).state;
    }
    expect(current.achievements).toHaveLength(30);
    expect(current.achievements).toContain("boss_slayer");
  });
});
