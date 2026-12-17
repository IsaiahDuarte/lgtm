import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CORE_TUNING } from "../content/events";
import { ACT1_UPGRADES } from "../content/upgrades";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { arr, dollars, lessons, seconds, users, xp } from "../units";
import { isMilestoneConditionMet } from "./milestones";
import { canAffordUpgrade } from "./upgrades";
import { getUpgradeLevel, upgradeCost } from "../formulas";

describe("economy upgrades, BuyAllAffordable, models, milestones, and passive income", () => {
  it("buys Tools, Skills, and Practices, enforces prereqs/caps, and unlocks models", () => {
    const base = {
      ...createInitialState(1),
      currencies: {
        ...createInitialState(1).currencies,
        dollars: dollars(500),
        xp: xp(200),
        lessons: lessons(10),
      },
      model: {
        ...createInitialState(1).model,
        availableModelIds: ["tab-complete", "quill-chat"],
      },
    };

    // Prereq locked
    expect(
      step(base, { type: "BuyUpgrade", category: "tools", upgradeId: "pro_plan" }).events[0],
    ).toEqual({ type: "CommandRejected", commandType: "BuyUpgrade", reason: "locked" });

    // Buy plus_plan -> unlocks pro_plan + awards m_first_upgrade milestone
    const boughtPlus = step(base, {
      type: "BuyUpgrade",
      category: "tools",
      upgradeId: "plus_plan",
    });
    expect(boughtPlus.events.some((e) => e.type === "UpgradePurchased")).toBe(true);
    expect(boughtPlus.events.some((e) => e.type === "MilestoneAchieved")).toBe(true);
    expect(boughtPlus.state.currencies.tokenCap).toBe(CORE_TUNING.tokens.initialCap + 10);

    // Buy quill_chat -> unlocks and selects model
    const boughtModel = step(boughtPlus.state, {
      type: "BuyUpgrade",
      category: "tools",
      upgradeId: "quill_chat",
    });
    expect(
      boughtModel.events.some((e) => e.type === "ModelUnlocked" && e.modelId === "quill-chat"),
    ).toBe(true);
    expect(boughtModel.state.model.activeModelId).toBe("quill-chat");

    // Maxed out rejection
    expect(
      step(boughtModel.state, { type: "BuyUpgrade", category: "tools", upgradeId: "quill_chat" })
        .events[0],
    ).toEqual({ type: "CommandRejected", commandType: "BuyUpgrade", reason: "invalid_state" });

    // Switch back to tab-complete via SelectModel
    const switched = step(boughtModel.state, { type: "SelectModel", modelId: "tab-complete" });
    expect(switched.state.model.activeModelId).toBe("tab-complete");
    expect(switched.events).toEqual([{ type: "ModelSelected", modelId: "tab-complete" }]);

    // Buy skill & practice
    const skillRes = step(switched.state, {
      type: "BuyUpgrade",
      category: "skills",
      upgradeId: "review_speed",
    });
    expect(skillRes.state.upgrades.skills["review_speed"]).toBe(1);
    const practiceRes = step(skillRes.state, {
      type: "BuyUpgrade",
      category: "practices",
      upgradeId: "linter",
    });
    expect(practiceRes.state.upgrades.practices["linter"]).toBe(1);
  });

  it("guarantees BuyAllAffordable produces identical state to repeated single cheapest BuyUpgrade calls", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("tools" as const, "skills" as const, "practices" as const),
        fc.integer({ min: 0, max: 1200 }),
        (category, budget) => {
          const base = createInitialState(77);
          const initial: GameState = {
            ...base,
            currencies: {
              ...base.currencies,
              dollars: dollars(budget),
              xp: xp(budget),
              lessons: lessons(Math.min(budget, 40)),
            },
            model: { ...base.model, availableModelIds: ["tab-complete", "quill-chat"] },
          };

          const bulk = step(initial, { type: "BuyAllAffordable", category }).state;

          let manual = initial;
          for (;;) {
            let bestId: string | null = null;
            let bestCost = Number.POSITIVE_INFINITY;
            for (const def of ACT1_UPGRADES) {
              if (def.category !== category || !canAffordUpgrade(manual, def)) continue;
              const cost = upgradeCost(def, getUpgradeLevel(manual, def));
              if (cost < bestCost) {
                bestCost = cost;
                bestId = def.id;
              }
            }
            if (bestId === null) break;
            manual = step(manual, { type: "BuyUpgrade", category, upgradeId: bestId }).state;
          }

          expect(bulk).toEqual(manual);
        },
      ),
    );
  });

  it("accrues passive revenue, expires rollbacks, unlocks models on ticket count, and gates Act 2 toggles", () => {
    const base = createInitialState(5);
    expect(
      step(base, { type: "ToggleFeature", feature: "yoloMode", enabled: true }).events[0],
    ).toEqual({ type: "CommandRejected", commandType: "ToggleFeature", reason: "locked" });

    const act2Locked = { ...base, clock: { ...base.clock, act: 2 as const } };
    expect(
      step(act2Locked, { type: "ToggleFeature", feature: "yoloMode", enabled: true }).events[0],
    ).toEqual({ type: "CommandRejected", commandType: "ToggleFeature", reason: "locked" });

    const act2Unlocked = {
      ...act2Locked,
      upgrades: { ...act2Locked.upgrades, tools: { yolo_mode_unlock: 1 } },
    };
    const toggled = step(act2Unlocked, {
      type: "ToggleFeature",
      feature: "yoloMode",
      enabled: true,
    });
    expect(toggled.state.upgrades.toggles.yoloMode).toBe(true);

    const earning = {
      ...base,
      product: { ...base.product, users: users(100), arr: arr(3600) },
      prod: { ...base.prod, rolledBack: [{ ticketId: "t-01-blue-button", untilSec: seconds(5) }] },
      stats: { ...base.stats, ticketsShipped: 20 },
    };
    const ticked = step(earning, { type: "Tick", dt: seconds(10) });
    expect(ticked.state.prod.rolledBack).toHaveLength(0);
    expect(ticked.state.currencies.dollars).toBeGreaterThan(0);
    expect(ticked.state.model.availableModelIds).toContain("quill-chat");
    expect(ticked.state.stats.achievedMilestones).toContain("m_twenty_tickets");
    expect(ticked.state.story.firedBeatIds).toContain("perf_review_act1_triggered");

    // Reject unknown/locked SelectModel and insufficient funds/unknown BuyUpgrade
    expect(step(base, { type: "SelectModel", modelId: "unknown" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "SelectModel",
      reason: "not_found",
    });
    expect(step(base, { type: "SelectModel", modelId: "quill-chat" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "SelectModel",
      reason: "locked",
    });
    expect(step(base, { type: "SelectModel", modelId: "tab-complete" }).events).toEqual([]);
    expect(
      step(base, { type: "BuyUpgrade", category: "tools", upgradeId: "unknown" }).events[0],
    ).toEqual({
      type: "CommandRejected",
      commandType: "BuyUpgrade",
      reason: "not_found",
    });
    expect(
      step(base, { type: "BuyUpgrade", category: "tools", upgradeId: "plus_plan" }).events[0],
    ).toEqual({
      type: "CommandRejected",
      commandType: "BuyUpgrade",
      reason: "insufficient_funds",
    });

    const richStats = {
      ...base,
      product: { ...base.product, users: users(600), arr: arr(3600) },
      model: { ...base.model, unlockedModelIds: ["tab-complete", "quill-chat"] },
      stats: {
        ...base.stats,
        hunksAccepted: 100,
        commitsLanded: 20,
        bugsCaughtByReview: 5,
        bugsCaughtByCi: 5,
        incidentsSurvived: 3,
        prsMerged: 10,
        ticketsShipped: 20,
        flowStatesTriggered: 2,
        goldenPromptsTapped: 2,
      },
    };
    const milestoneTick = step(richStats, { type: "Tick", dt: seconds(1) });
    expect(milestoneTick.state.stats.achievedMilestones.length).toBeGreaterThanOrEqual(14);
    expect(isMilestoneConditionMet(richStats, { kind: "hunks_accepted", count: 50 })).toBe(true);
    expect(isMilestoneConditionMet(richStats, { kind: "prs_merged", count: 5 })).toBe(true);
  });
});
