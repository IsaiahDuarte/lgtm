import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { BRAND, brandedName, TIER_NAMES, tierName } from "./content/brand";
import { getModelCapabilities, getModelDef } from "./content/catalog";
import {
  BEAT_MAX,
  BEAT_MIN,
  LEGACY_MODEL_ALIASES,
  MODEL_ID_BY_TIER,
  resolveModelId,
  TIER_ORDER,
  TIER_RANK,
  tierOf,
  TOKENS_PER_LINE,
} from "./content/model-tiers";
import { EVENTS_TUNING } from "./content/events";
import { effectiveBugChance, effectivePromptTokenCost } from "./formulas";
import {
  beatOverflow,
  effectiveBeat,
  effectiveLanesForModel,
  tierPerHunkWeight,
  tierSpeedTokPerSec,
  tierWeight,
} from "./formulas-tiers";
import { createInitialState } from "./state";
import type { GameState } from "./state";
import { step } from "./step";
import { hunkCount, ratio, seconds, tokens } from "./units";

function stateForTier(modelId: string): GameState {
  const base = createInitialState(77);
  return {
    ...base,
    clock: { ...base.clock, act: 3, careerLevel: "senior" },
    model: {
      ...base.model,
      activeModelId: modelId,
      availableModelIds: ["tab-complete", modelId],
      unlockedModelIds: ["tab-complete", modelId],
    },
  };
}

describe("V7 Teraflop brand, tier roles, and legacy alias lookup", () => {
  it("exports locked Teraflop naming with unbranded Tab-complete starter", () => {
    expect(BRAND).toBe("Teraflop");
    expect(TIER_ORDER).toEqual(["starter", "fast", "workhorse", "heavy", "flagship"]);
    expect(TIER_ORDER.map((r) => TIER_RANK[r])).toEqual([0, 1, 2, 3, 4]);
    expect(TIER_ORDER.map(tierName)).toEqual([
      "Tab-complete",
      "Toaster",
      "Workstation",
      "Mainframe",
      "Megacluster",
    ]);
    expect(TIER_NAMES.fast).toBe("Toaster");
    expect(brandedName("starter")).toBe("Tab-complete");
    expect(brandedName("fast")).toBe("Teraflop Toaster");
    expect(brandedName("workhorse")).toBe("Teraflop Workstation");
    expect(brandedName("heavy")).toBe("Teraflop Mainframe");
    expect(brandedName("flagship")).toBe("Teraflop Megacluster");
    expect(TOKENS_PER_LINE).toBe(10);
  });

  it("resolves retired quill-2-turbo silently to Heavyweight (quill-3-reasoning)", () => {
    expect(LEGACY_MODEL_ALIASES["quill-2-turbo"]).toBe("quill-3-reasoning");
    expect(resolveModelId("quill-2-turbo")).toBe("quill-3-reasoning");
    expect(resolveModelId("quill-chat")).toBe("quill-chat");
    expect(tierOf("quill-2-turbo")).toBe("heavy");
    expect(tierOf("unknown-id")).toBe("starter");
    expect(getModelDef("quill-2-turbo")?.id).toBe("quill-3-reasoning");
    expect(getModelCapabilities("quill-2-turbo").showsThinkingBubble).toBe(true);
  });
});

describe("V7 tier formulas: monotonic ladder, signature stance combos, and readable beat clamp", () => {
  it("strictly increases Speed and Weight at every tier jump with zero upgrades owned", () => {
    const modelIds = TIER_ORDER.map((role) => MODEL_ID_BY_TIER[role]);
    const speeds = modelIds.map((id) => tierSpeedTokPerSec(stateForTier(id)));
    const weights = modelIds.map((id) => tierWeight(stateForTier(id)));
    const efficiencies = modelIds.map((id) => {
      const s = stateForTier(id);
      return tierPerHunkWeight(s) / effectivePromptTokenCost(s);
    });

    expect(speeds).toEqual([7, 46, 123, 222, 429]);
    expect(weights).toEqual([1, 1.1, 2, 4, 6]);
    for (let i = 1; i < TIER_ORDER.length; i += 1) {
      expect(speeds[i]).toBeGreaterThan(speeds[i - 1] ?? 0);
      expect(weights[i]).toBeGreaterThan(weights[i - 1] ?? 0);
      expect(efficiencies[i]).toBeLessThan(efficiencies[i - 1] ?? Number.POSITIVE_INFINITY);
    }

    // Flagship scales from 2 lanes (x6, 429 tok/s) up to 8 lanes (x24, 1714 tok/s).
    const maxSwarm: GameState = {
      ...stateForTier("quill-swarm"),
      upgrades: { ...createInitialState(1).upgrades, skills: { swarm_lanes: 6 } },
    };
    expect(effectiveLanesForModel(maxSwarm)).toBe(8);
    expect(tierWeight(maxSwarm)).toBe(24);
    expect(tierSpeedTokPerSec(maxSwarm)).toBe(1714);

    // Flagship total tierWeight ALWAYS equals lanes * tierPerHunkWeight even with extraLines >= 15.
    const boostedSwarm: GameState = {
      ...maxSwarm,
      upgrades: {
        ...maxSwarm.upgrades,
        tools: { context_boost: 15 },
        skills: { swarm_lanes: 6 },
      },
    };
    expect(tierWeight(boostedSwarm)).toBeCloseTo(
      effectiveLanesForModel(boostedSwarm) * tierPerHunkWeight(boostedSwarm),
      6,
    );
  });

  it("delivers §5.3 signature stance combos and phase-staggers Flagship lanes", () => {
    // Fast + YOLO ("Speedrun"): overflows beat floor into ~x1.4 Weight without strobing.
    const fastYolo: GameState = {
      ...stateForTier("quill-chat"),
      v6: { ...stateForTier("quill-chat").v6, stance: "yolo" },
    };
    expect(effectiveBeat(fastYolo)).toBe(BEAT_MIN);
    expect(beatOverflow(fastYolo)).toBeGreaterThan(1);
    expect(tierWeight(fastYolo)).toBeCloseTo(1.4, 2);

    // Workhorse + Careful ("Night shift"): slower readable beat, cleaner bugs, auto-prompts.
    const workhorseCareful: GameState = {
      ...stateForTier("quill-agent"),
      v6: { ...stateForTier("quill-agent").v6, stance: "careful" },
    };
    expect(effectiveBeat(workhorseCareful)).toBeCloseTo(1.755, 3);
    expect(effectiveBugChance(workhorseCareful)).toBeLessThan(
      effectiveBugChance(stateForTier("quill-agent")),
    );

    // Heavy + ULTRATHINK ("Big Brain"): Weight x4 -> x8 and 2x token cost.
    const heavy = stateForTier("quill-3-reasoning");
    const heavyUltra: GameState = {
      ...heavy,
      v6: { ...heavy.v6, stance: "ultra" },
    };
    expect(tierWeight(heavyUltra)).toBe(8);
    expect(effectivePromptTokenCost(heavyUltra)).toBe(46);

    // Heavy + Careful clamps cleanly at BEAT_MAX (2.4s).
    const heavyCareful: GameState = {
      ...heavy,
      v6: { ...heavy.v6, stance: "careful" },
    };
    expect(effectiveBeat(heavyCareful)).toBe(BEAT_MAX);

    // Flagship lanes phase-stagger by laneIndex * beat / lanes so 8 lanes never land in unison.
    const swarm8: GameState = {
      ...stateForTier("quill-swarm"),
      currencies: {
        ...stateForTier("quill-swarm").currencies,
        tokens: tokens(400),
        tokenCap: tokens(400),
      },
      upgrades: {
        ...stateForTier("quill-swarm").upgrades,
        tools: { plus_plan: 10, max_plan: 12 },
        skills: { swarm_lanes: 6 },
      },
      sprint: { ...stateForTier("quill-swarm").sprint, hunksRequiredForTicket: hunkCount(400) },
      swarmLaneCount: 8,
      agentAutoPromptCooldownSec: seconds(0),
    };
    const ticked = step(swarm8, { type: "Tick", dt: seconds(0.05) });
    const beat = effectiveBeat(swarm8);
    const byLane = [...ticked.state.editor.hunks].sort((a, b) => a.laneIndex - b.laneIndex);
    expect(byLane).toHaveLength(8);
    expect(byLane[0]?.stallRemainingSec).toBeUndefined();
    for (let lane = 1; lane < 8; lane += 1) {
      expect(byLane[lane]?.stallRemainingSec).toBeCloseTo((lane * beat) / 8, 4);
    }
  });

  it("holds effectiveBeat strictly within [1.1s, 2.4s] across ALL tier x stance x upgrade x burst combos", () => {
    const modelIds = TIER_ORDER.map((r) => MODEL_ID_BY_TIER[r]);
    fc.assert(
      fc.property(
        fc.constantFrom(...modelIds),
        fc.constantFrom("standard" as const, "careful" as const, "ultra" as const, "yolo" as const),
        fc.integer({ min: 0, max: 20 }),
        fc.integer({ min: 0, max: 20 }),
        fc.integer({ min: 0, max: 6 }),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.integer({ min: 0, max: 3 }),
        fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true }),
        (
          modelId,
          stance,
          fastStream,
          contextBoost,
          swarmLanes,
          flowOn,
          goldenOn,
          yoloToggle,
          mergeLordOn,
          rewriteStacks,
          debtLevel,
        ) => {
          const base = stateForTier(modelId);
          const state: GameState = {
            ...base,
            flow: { ...base.flow, activeRemainingSec: seconds(flowOn ? 8 : 0) },
            events: {
              ...base.events,
              activeEvent: goldenOn
                ? {
                    kind: "golden_prompt",
                    id: "gp-prop",
                    phase: "active",
                    remainingSec: seconds(8),
                    durationSec: seconds(10),
                    speedMultiplier: EVENTS_TUNING.goldenPrompt.speedMultiplier,
                  }
                : null,
            },
            upgrades: {
              ...base.upgrades,
              tools: { fast_stream: fastStream, context_boost: contextBoost },
              skills: { swarm_lanes: swarmLanes },
              toggles: { yoloMode: yoloToggle, fridayDeploys: false },
            },
            v6: {
              ...base.v6,
              stance,
              debt: { ...base.v6.debt, level01: ratio(debtLevel), rewriteStacks },
              quirks: {
                ...base.v6.quirks,
                mergeLordRemainingSec: seconds(mergeLordOn ? 20 : 0),
              },
            },
          };

          const beat = effectiveBeat(state);
          expect(beat).toBeGreaterThanOrEqual(BEAT_MIN);
          expect(beat).toBeLessThanOrEqual(BEAT_MAX);
          expect(beatOverflow(state)).toBeGreaterThanOrEqual(1);
          expect(tierWeight(state)).toBeGreaterThanOrEqual(1);
          expect(tierSpeedTokPerSec(state)).toBeGreaterThanOrEqual(1);
        },
      ),
      { numRuns: 200 },
    );
  });
});
