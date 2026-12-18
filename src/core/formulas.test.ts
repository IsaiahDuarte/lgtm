import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ACT23_TUNING } from "./content/act23/tuning-act23";
import { CORE_TUNING, EVENTS_TUNING } from "./content/events";
import { ACT1_MODELS } from "./content/models";
import type { UpgradeDef } from "./content/schemas";
import { ACT1_UPGRADES, getAct1Upgrade } from "./content/upgrades";
import {
  activeModelDef,
  bulkUpgradeCost,
  effectiveBugChance,
  effectiveCiCoverage,
  effectiveDollarsPerSec,
  effectiveFlowDurationSec,
  effectiveFlowMeterPerCommit,
  effectiveHunkCodeValueMultiplier,
  effectiveIncidentLessons,
  effectiveLinesPerHunk,
  effectiveLinesPerReviewTap,
  effectivePromptTokenCost,
  effectiveReviewXp,
  effectiveServerCapacity,
  effectiveSkimAccuracy,
  effectiveStreamDurationSec,
  effectiveTokenCap,
  effectiveTokenRefillPerSec,
  formatUpgradeEffect,
  goldenPromptBonusDollars,
  hunkAcceptBountyDollars,
  incidentHazardPerMin,
  resolveMttrTier,
  upgradeCost,
} from "./formulas";
import { effectiveAiReviewTokenCost, effectiveSkimDurationSec } from "./formulas-v1";
import { createInitialState } from "./state";
import { arr, ratio, seconds, users } from "./units";

describe("core formulas", () => {
  it("computes strictly increasing upgrade costs for costGrowth > 1 and accurate bulk sums", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 500 }),
        fc.double({ min: 1.01, max: 3, noNaN: true, noDefaultInfinity: true }),
        fc.integer({ min: 0, max: 12 }),
        (baseCost, costGrowth, level) => {
          const def: UpgradeDef = {
            id: "test_upg",
            category: "tools",
            act: 1,
            currency: "dollars",
            maxLevel: 20,
            baseCost,
            costGrowth,
            changesPlay: false,
            requiredCareerLevel: "junior",
            effectKind: "token_cap",
            effectPerLevel: 10,
          };
          const c0 = upgradeCost(def, level);
          const c1 = upgradeCost(def, level + 1);
          expect(c1).toBeGreaterThan(c0);
          expect(bulkUpgradeCost(def, level, 2)).toBe(c0 + c1);
          expect(bulkUpgradeCost(def, level, 0)).toBe(0);
        },
      ),
    );
  });

  it("keeps flat upgrade cost when costGrowth === 1", () => {
    const autoCommit = getAct1Upgrade("auto_commit");
    expect(autoCommit).toBeDefined();
    if (autoCommit === undefined) return;
    expect(upgradeCost(autoCommit, 0)).toBe(autoCommit.baseCost);
    expect(upgradeCost(autoCommit, 3)).toBe(autoCommit.baseCost);
  });

  it("derives token, stream, bug, review, coverage, and flow stats from upgrades and buffs", () => {
    const base = createInitialState(1);
    expect(activeModelDef(base).id).toBe("tab-complete");
    expect(effectiveTokenCap(base)).toBe(CORE_TUNING.tokens.initialCap);
    expect(effectiveTokenRefillPerSec(base)).toBe(CORE_TUNING.tokens.initialRefillPerSec);
    expect(effectivePromptTokenCost(base)).toBe(ACT1_MODELS[0].tokenCost);
    expect(effectiveAiReviewTokenCost(base)).toBe(CORE_TUNING.review.aiReviewTokenCost);
    expect(effectiveLinesPerHunk(base)).toBe(1);

    const upgraded = {
      ...base,
      model: { ...base.model, activeModelId: "quill-chat" },
      upgrades: {
        ...base.upgrades,
        tools: { plus_plan: 2, pro_plan: 2, fast_stream: 2, context_boost: 2, dnd_mode: 1 },
        skills: {
          prompt_efficiency: 2,
          bigger_hunks: 1,
          clear_spec: 2,
          eagle_eye: 2,
          skim_accuracy: 2,
          unit_tests: 2,
          coffee_pot: 2,
          deep_focus: 2,
        },
        practices: { postmortem_template: 2 },
      },
      prod: { ...base.prod, coverageDebt: ratio(0.15) },
      flow: { ...base.flow, activeRemainingSec: seconds(5) },
    };

    const proPlanPerLevel = getAct1Upgrade("pro_plan")?.effectPerLevel ?? 0;
    const plusPlanPerLevel = getAct1Upgrade("plus_plan")?.effectPerLevel ?? 0;
    expect(effectiveTokenCap(upgraded)).toBe(CORE_TUNING.tokens.initialCap + 2 * plusPlanPerLevel);
    expect(effectiveTokenRefillPerSec(upgraded)).toBeCloseTo(
      CORE_TUNING.tokens.initialRefillPerSec * (1 + 2 * proPlanPerLevel),
    );
    expect(effectiveLinesPerHunk(upgraded)).toBe(5 + 2 + 1);
    expect(effectivePromptTokenCost(upgraded)).toBe(1);
    expect(effectiveStreamDurationSec(upgraded)).toBeLessThan(effectiveStreamDurationSec(base));
    expect(effectiveBugChance(upgraded)).toBeCloseTo(0.22 * (1 - 0.16));
    expect(effectiveReviewXp(upgraded, "eagle_eye")).toBeGreaterThan(
      CORE_TUNING.review.eagleEyeBaseXp,
    );
    expect(effectiveReviewXp(upgraded, "queue")).toBeGreaterThan(CORE_TUNING.review.eagleEyeBaseXp);
    expect(effectiveReviewXp(upgraded, "skim")).toBeGreaterThan(CORE_TUNING.review.skimCatchBaseXp);
    expect(effectiveReviewXp(upgraded, "clean")).toBe(
      CORE_TUNING.review.cleanReviewBaseXp + 2 * CORE_TUNING.review.cleanReviewXpPerSkimLevel,
    );
    expect(effectiveSkimAccuracy(upgraded)).toBeCloseTo(0.6 + 0.16);
    expect(effectiveCiCoverage(upgraded)).toBeCloseTo(0.25 + 0.24 - 0.15);
    expect(effectiveFlowDurationSec(upgraded)).toBe(EVENTS_TUNING.flow.baseDurationSec + 6);
    const coffeePerLevel = getAct1Upgrade("coffee_pot")?.effectPerLevel ?? 0;
    const focusFilterPerLevel = getAct1Upgrade("dnd_mode")?.effectPerLevel ?? 0;
    expect(effectiveFlowMeterPerCommit(upgraded)).toBeCloseTo(
      CORE_TUNING.commit.flowMeterPerCommit * (1 + 2 * coffeePerLevel + focusFilterPerLevel),
    );
    expect(effectiveIncidentLessons(upgraded, resolveMttrTier(seconds(5)))).toBe(
      Math.round(4 * 1.6),
    );
  });

  it("drops bug chance to 0 and accelerates streaming 5x during active Golden Prompt", () => {
    const base = createInitialState(2);
    const activeGp = {
      ...base,
      events: {
        ...base.events,
        activeEvent: {
          kind: "golden_prompt" as const,
          id: "gp-1",
          phase: "active" as const,
          remainingSec: seconds(8),
          durationSec: seconds(10),
          speedMultiplier: 5,
        },
      },
    };
    expect(effectiveBugChance(activeGp)).toBe(0);
    expect(effectiveAiReviewTokenCost(activeGp)).toBe(0);
    expect(effectiveStreamDurationSec(activeGp)).toBeCloseTo(effectiveStreamDurationSec(base) / 5);
  });

  it("accounts for rolled-back tickets, server overload, and threshold_incident minUsers", () => {
    const base = createInitialState(3);
    const withProd = {
      ...base,
      clock: { ...base.clock, elapsedSec: seconds(10) },
      product: { ...base.product, users: users(300), arr: arr(7200) },
      prod: {
        ...base.prod,
        rolledBack: [{ ticketId: "t-01-blue-button", untilSec: seconds(50) }],
        latentBugs: [
          {
            id: "b-n1",
            bugType: "n_plus_one" as const,
            severity: "major" as const,
            ticketId: "t-01-blue-button",
            introducedAtSec: seconds(1),
          },
        ],
      },
    };
    expect(effectiveServerCapacity(withProd)).toBe(250);
    // 7200 - 2400 = 4800 ARR -> 4800/3600 * 0.5 overload penalty
    expect(effectiveDollarsPerSec(withProd)).toBeCloseTo((4800 / 3600) * 0.5);
    // n_plus_one requires >= 500 users
    expect(incidentHazardPerMin(withProd)).toBe(0);

    const highUsers = {
      ...withProd,
      product: { ...withProd.product, users: users(600) },
    };
    expect(incidentHazardPerMin(highUsers)).toBeGreaterThan(0);
    expect(goldenPromptBonusDollars(highUsers)).toBeGreaterThanOrEqual(
      EVENTS_TUNING.goldenPrompt.minBonusDollars,
    );
    expect(hunkAcceptBountyDollars(base)).toBe(0);
    expect(hunkAcceptBountyDollars(base, true)).toBe(
      Math.round(
        CORE_TUNING.economy.hunkAcceptMinDollars * CORE_TUNING.economy.lgtmBountyMultiplier,
      ),
    );
    const highArr = { ...base, product: { ...base.product, arr: arr(360_000) } };
    const scaledBase = Math.max(
      CORE_TUNING.economy.hunkAcceptMinDollars,
      Math.round(effectiveDollarsPerSec(highArr) * CORE_TUNING.economy.hunkAcceptIncomeSeconds),
    );
    expect(hunkAcceptBountyDollars(highArr, false)).toBe(0);
    expect(hunkAcceptBountyDollars(highArr, true)).toBe(
      Math.round(scaledBase * CORE_TUNING.economy.lgtmBountyMultiplier),
    );
    const streaking = { ...highArr, stats: { ...highArr.stats, lgtmStreak: 10 } };
    expect(hunkAcceptBountyDollars(streaking, true)).toBe(
      Math.round(
        scaledBase *
          CORE_TUNING.economy.lgtmBountyMultiplier *
          (1 + CORE_TUNING.economy.lgtmStreakBonusMax),
      ),
    );
    expect(hunkAcceptBountyDollars(streaking, false)).toBe(0);
  });

  it("resolves all four MTTR tiers and formats every upgrade effect cleanly", () => {
    expect(resolveMttrTier(seconds(10)).tier).toBe("S");
    expect(resolveMttrTier(seconds(18)).tier).toBe("A");
    expect(resolveMttrTier(seconds(30)).tier).toBe("B");
    expect(resolveMttrTier(seconds(99)).tier).toBe("C");

    for (const def of ACT1_UPGRADES) {
      const formatted = formatUpgradeEffect(def);
      expect(formatted.length).toBeGreaterThan(0);
      expect(Number.isNaN(Number(formatted))).toBe(false);
    }
  });

  it("computes effectiveSkimDurationSec from base, Speed Reading levels, and minSkimDurationSec floor", () => {
    const base = createInitialState(4);
    const speedUpgrade = ACT1_UPGRADES.find((u) => u.id === "review_speed");
    expect(speedUpgrade).toBeDefined();
    const perLevel = speedUpgrade?.effectPerLevel ?? 0;
    const baseSec = CORE_TUNING.review.baseSkimDurationSec;
    const minSec = CORE_TUNING.review.minSkimDurationSec;
    expect(effectiveSkimDurationSec(base)).toBe(baseSec);

    const lvl1 = { ...base, upgrades: { ...base.upgrades, skills: { review_speed: 1 } } };
    expect(effectiveSkimDurationSec(lvl1)).toBeCloseTo(Math.max(minSec, baseSec / (1 + perLevel)));

    const lvl2 = { ...base, upgrades: { ...base.upgrades, skills: { review_speed: 2 } } };
    expect(effectiveSkimDurationSec(lvl2)).toBeCloseTo(
      Math.max(minSec, baseSec / (1 + 2 * perLevel)),
    );
    expect(effectiveSkimDurationSec(lvl2)).toBeLessThan(effectiveSkimDurationSec(lvl1));

    const maxLevels = Math.ceil(baseSec / minSec / Math.max(perLevel, 0.01)) + 2;
    const maxed = { ...base, upgrades: { ...base.upgrades, skills: { review_speed: maxLevels } } };
    expect(effectiveSkimDurationSec(maxed)).toBe(minSec);
  });

  it("scales LGTM bounty with Context Boost/models and gives Tight Prompts Lv 1 immediate token savings", () => {
    const base = createInitialState(5);
    expect(effectiveHunkCodeValueMultiplier(base)).toBe(1);
    const boosted = {
      ...base,
      model: { ...base.model, activeModelId: "quill-chat" },
      upgrades: {
        ...base.upgrades,
        tools: { context_boost: 5 },
        skills: { bigger_hunks: 2, prompt_efficiency: 1, review_speed: 1 },
      },
    };
    expect(effectiveLinesPerHunk(boosted)).toBe(12);
    expect(effectiveHunkCodeValueMultiplier(boosted)).toBeCloseTo(
      1 + 11 * CORE_TUNING.economy.hunkValueBonusPerExtraLine,
    );
    expect(hunkAcceptBountyDollars(boosted, true)).toBeGreaterThan(
      hunkAcceptBountyDollars(base, true),
    );
    expect(effectivePromptTokenCost(boosted)).toBe(3);
    expect(
      effectivePromptTokenCost({
        ...base,
        upgrades: { ...base.upgrades, skills: { prompt_efficiency: 1 } },
      }),
    ).toBe(1);
    expect(effectiveLinesPerReviewTap(boosted)).toBe(2);
    const withMaxPlan = {
      ...base,
      upgrades: { ...base.upgrades, tools: { pro_plan: 10, max_plan: 4 } },
    };
    expect(effectiveTokenCap(withMaxPlan)).toBe(CORE_TUNING.tokens.initialCap + 4 * 25);
    expect(effectiveTokenRefillPerSec(withMaxPlan)).toBeCloseTo(
      CORE_TUNING.tokens.initialRefillPerSec *
        (1 + 10 * 0.3 + 4 * ACT23_TUNING.tokens.maxPlanRefillPctPerLevel),
    );
  });
});
