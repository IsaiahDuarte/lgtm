import { describe, expect, it } from "vitest";
import { EVENTS_TUNING } from "./content/events";
import { BEAT_MAX, BEAT_MIN } from "./content/model-tiers";
import {
  effectiveHunkCredit,
  effectiveHunkCreditExact,
  effectivePromptPower,
  effectiveStreamDurationSec,
  effectiveTokensPerSec,
  hunkCreditForAccept,
} from "./formulas";
import { effectiveAutoPromptIntervalSec } from "./formulas-v1";
import { getDerivedStats } from "./selectors/selectors";
import { getActivePrStageSnapshot } from "./selectors/stage-selectors";
import { createInitialState } from "./state";
import type { GameState } from "./state";
import { seconds } from "./units";

const CAREER_BY_ACT = { 1: "junior", 2: "mid", 3: "senior" } as const;

function stateWithModel(modelId: string, act: 1 | 2 | 3 = 2): GameState {
  const base = createInitialState(11);
  return {
    ...base,
    clock: { ...base.clock, act, careerLevel: CAREER_BY_ACT[act] },
    model: {
      ...base.model,
      activeModelId: modelId,
      availableModelIds: ["tab-complete", modelId],
      unlockedModelIds: ["tab-complete", modelId],
    },
  };
}

describe("Readable V7 prompt cadence, fractional carry helpers, and tokens/sec", () => {
  it("clamps stream + auto-prompt beats into [1.1s, 2.4s] across normal play and energized bursts", () => {
    const agent = stateWithModel("quill-agent", 2);
    const heavy = stateWithModel("quill-3-reasoning", 2);
    const carefulHeavy: GameState = {
      ...heavy,
      v6: { ...heavy.v6, stance: "careful" },
    };

    expect(effectiveStreamDurationSec(agent)).toBeCloseTo(1.3, 5);
    expect(effectiveAutoPromptIntervalSec(agent)).toBeCloseTo(1.3, 5);
    expect(effectiveStreamDurationSec(heavy)).toBeCloseTo(1.8, 5);
    expect(effectiveStreamDurationSec(carefulHeavy)).toBe(BEAT_MAX);

    const maxedNormal: GameState = {
      ...heavy,
      upgrades: {
        ...heavy.upgrades,
        tools: { fast_stream: 14 },
        toggles: { yoloMode: true, fridayDeploys: false },
      },
      v6: {
        ...heavy.v6,
        stance: "yolo",
        debt: { ...heavy.v6.debt, rewriteStacks: 3 },
      },
    };
    expect(effectiveStreamDurationSec(maxedNormal)).toBe(BEAT_MIN);
    expect(effectiveAutoPromptIntervalSec(maxedNormal)).toBe(BEAT_MIN);

    const withFlow: GameState = {
      ...maxedNormal,
      flow: { ...maxedNormal.flow, activeRemainingSec: seconds(10) },
    };
    const withGolden: GameState = {
      ...maxedNormal,
      events: {
        ...maxedNormal.events,
        activeEvent: {
          kind: "golden_prompt",
          id: "gp-burst",
          phase: "active",
          remainingSec: seconds(8),
          durationSec: seconds(10),
          speedMultiplier: EVENTS_TUNING.goldenPrompt.speedMultiplier,
        },
      },
    };
    const withAutopilot: GameState = {
      ...maxedNormal,
      v6: {
        ...maxedNormal.v6,
        autopilot: { ...maxedNormal.v6.autopilot, phase: "running", remainingSec: seconds(30) },
      },
    };

    for (const burst of [withFlow, withGolden, withAutopilot]) {
      expect(effectiveStreamDurationSec(burst)).toBe(BEAT_MIN);
      expect(effectiveAutoPromptIntervalSec(burst)).toBe(BEAT_MIN);
    }
  });

  it("scales promptPower + hunkCredit from tier weight, overflow, lines, and preserves fractional carry", () => {
    const chat = stateWithModel("quill-chat", 1);
    const agent = stateWithModel("quill-agent", 2);
    const heavy = stateWithModel("quill-3-reasoning", 2);
    const ultraHeavy: GameState = {
      ...heavy,
      v6: { ...heavy.v6, stance: "ultra" },
    };
    const bigLinesAgent: GameState = {
      ...agent,
      upgrades: {
        ...agent.upgrades,
        tools: { context_boost: 20 },
        skills: { bigger_hunks: 10 },
      },
    };

    expect(effectivePromptPower(chat)).toBeCloseTo(1.1, 5);
    expect(effectivePromptPower(agent)).toBe(2);
    expect(effectivePromptPower(heavy)).toBe(4);
    expect(effectiveHunkCreditExact(agent)).toBe(2);
    expect(effectiveHunkCredit(agent)).toBe(2);
    expect(effectiveHunkCreditExact(bigLinesAgent)).toBe(4);
    expect(effectiveHunkCreditExact(ultraHeavy)).toBe(8);
    expect(effectiveHunkCredit(ultraHeavy)).toBe(8);

    // Fractional carry sums exactly over N accepts without mutable state (1.45 * 20 = 29).
    const credits20 = Array.from({ length: 20 }, (_, idx) => hunkCreditForAccept(1.45, idx));
    expect(credits20.reduce((sum, credit) => sum + credit, 0)).toBe(29);
    expect(credits20.every((credit) => credit === 1 || credit === 2)).toBe(true);

    const creditsHalf = Array.from({ length: 4 }, (_, idx) => hunkCreditForAccept(2.5, idx));
    expect(creditsHalf).toEqual([2, 3, 2, 3]);

    const creditsQuarter = Array.from({ length: 8 }, (_, idx) => hunkCreditForAccept(3.25, idx));
    expect(creditsQuarter.reduce((sum, credit) => sum + credit, 0)).toBe(26);
    expect(hunkCreditForAccept(0.5, 0)).toBe(1);
  });

  it("scales effectiveTokensPerSec strictly monotonically across tiers, Fast Stream overflow, bursts, and Swarm", () => {
    const tab = stateWithModel("tab-complete", 1);
    const chat = stateWithModel("quill-chat", 1);
    const agent = stateWithModel("quill-agent", 2);
    const heavy = stateWithModel("quill-3-reasoning", 2);
    const heavyLv10: GameState = {
      ...heavy,
      upgrades: { ...heavy.upgrades, tools: { fast_stream: 10 } },
    };
    const heavyLv20: GameState = {
      ...heavyLv10,
      upgrades: { ...heavyLv10.upgrades, tools: { fast_stream: 20 } },
    };
    const heavyFlow: GameState = {
      ...heavyLv20,
      flow: { ...heavyLv20.flow, activeRemainingSec: seconds(10) },
    };
    const heavyGolden: GameState = {
      ...heavyFlow,
      events: {
        ...heavyFlow.events,
        activeEvent: {
          kind: "golden_prompt",
          id: "gp-tps",
          phase: "active",
          remainingSec: seconds(8),
          durationSec: seconds(10),
          speedMultiplier: EVENTS_TUNING.goldenPrompt.speedMultiplier,
        },
      },
    };
    const swarm: GameState = {
      ...stateWithModel("quill-swarm", 3),
      upgrades: {
        ...agent.upgrades,
        tools: { fast_stream: 8, context_boost: 8 },
        skills: { swarm_lanes: 4 },
      },
    };

    const progression = [tab, chat, agent, heavy, heavyLv10, heavyLv20, heavyFlow, heavyGolden].map(
      effectiveTokensPerSec,
    );
    expect(progression[0]).toBe(7);
    expect(progression[1]).toBe(46);
    expect(progression[2]).toBe(123);
    expect(progression[3]).toBe(222);
    for (let i = 1; i < progression.length; i += 1) {
      expect(progression[i]).toBeGreaterThan(progression[i - 1] ?? 0);
    }

    const swarmBase = stateWithModel("quill-swarm", 3);
    expect(effectiveTokensPerSec(swarmBase)).toBe(429);
    expect(effectiveTokensPerSec(swarm)).toBeGreaterThan(effectiveTokensPerSec(swarmBase));
    expect(effectiveTokensPerSec(swarm)).toBeGreaterThanOrEqual(1000);

    const derived = getDerivedStats(swarm);
    const stage = getActivePrStageSnapshot(swarm);
    expect(derived.tokensPerSec).toBe(effectiveTokensPerSec(swarm));
    expect(derived.promptPower).toBe(effectivePromptPower(swarm));
    expect(stage.tokensPerSec).toBe(effectiveTokensPerSec(swarm));
    expect(stage.promptPower).toBe(effectivePromptPower(swarm));
  });
});
