import { describe, expect, it } from "vitest";
import { getModelBenchmark, MODEL_BENCHMARKS } from "../core/content/v6/benchmarks";
import { getTierSnapshot } from "../core/selectors/tier-selectors";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { benchmarkBreakoutOverPct, formatBenchmarkDelta } from "./benchmark-modal";

function baseStateForModel(modelId: string): GameState {
  const base = createInitialState(11);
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

describe("V7 Teraflop benchmark parody cards", () => {
  it("defines all 4 unlock tiers in order with Teraflop names and no Quill/Parallax copy", () => {
    expect(MODEL_BENCHMARKS.map((entry) => entry.modelId)).toEqual([
      "quill-chat",
      "quill-agent",
      "quill-3-reasoning",
      "quill-swarm",
    ]);
    expect(MODEL_BENCHMARKS.map((entry) => entry.role)).toEqual([
      "fast",
      "workhorse",
      "heavy",
      "flagship",
    ]);
    expect(getModelBenchmark("tab-complete")).toBeNull();
    for (const def of MODEL_BENCHMARKS) {
      expect(def.title).toContain("Teraflop ");
      expect(def.summaryText).toMatch(/^Teraflop \w+ scores \d+ percent, breaking the chart\./);
      expect(def.bars).toHaveLength(4);
      expect(def.bars[0]?.label).toBe("Rival A");
      expect(def.bars[1]?.label).toBe("Rival B");
      expect(def.bars[2]?.isPreviousTier).toBe(true);
      expect(def.bars[3]?.isNewModel).toBe(true);
      expect(def.bars[3]?.breaksOut).toBe(true);
    }
  });

  it("matches exact Slice 1 base Speed and Weight deltas across every tier jump", () => {
    const pairs: readonly (readonly [string, string])[] = [
      ["tab-complete", "quill-chat"],
      ["quill-chat", "quill-agent"],
      ["quill-agent", "quill-3-reasoning"],
      ["quill-3-reasoning", "quill-swarm"],
    ];
    for (const [prevId, nextId] of pairs) {
      const def = getModelBenchmark(nextId);
      expect(def).not.toBeNull();
      if (def === null) continue;
      const prev = getTierSnapshot(baseStateForModel(prevId)).current;
      const next = getTierSnapshot(baseStateForModel(nextId)).current;
      expect(def.delta.prevSpeedTokPerSec).toBe(prev.speedTokPerSec);
      expect(def.delta.nextSpeedTokPerSec).toBe(next.speedTokPerSec);
      expect(def.delta.prevWeight).toBe(prev.weight);
      expect(def.delta.nextWeight).toBe(next.weight);
    }
  });

  it("formats Speed and Weight deltas without token currency glyphs", () => {
    const fast = getModelBenchmark("quill-chat");
    const flagship = getModelBenchmark("quill-swarm");
    expect(fast).not.toBeNull();
    expect(flagship).not.toBeNull();
    if (fast === null || flagship === null) return;
    expect(formatBenchmarkDelta(fast.delta)).toEqual({
      speedText: "Speed 7 → 46 tok/s",
      weightText: "Weight ×1 → ×1.1",
    });
    expect(formatBenchmarkDelta(flagship.delta)).toEqual({
      speedText: "Speed 222 → 429 tok/s",
      weightText: "Weight ×4 → ×6",
    });
    for (const def of MODEL_BENCHMARKS) {
      const formatted = formatBenchmarkDelta(def.delta);
      expect(formatted.speedText).not.toContain("◆");
      expect(formatted.weightText).not.toContain("◆");
    }
  });
});

describe("benchmarkBreakoutOverPct", () => {
  it("returns 0 for non-breakout bars and caps 300% Megacluster breakout at 34%", () => {
    const swarm = getModelBenchmark("quill-swarm");
    expect(swarm).not.toBeNull();
    if (swarm === null) return;
    const comp = swarm.bars[0];
    const hero = swarm.bars[3];
    expect(comp).toBeDefined();
    expect(hero).toBeDefined();
    if (comp === undefined || hero === undefined) return;
    expect(benchmarkBreakoutOverPct(comp, swarm.yAxisCap)).toBe(0);
    expect(benchmarkBreakoutOverPct(hero, swarm.yAxisCap)).toBe(34);
  });

  it("scales all 4 breakout bars monotonically up to the 34% cap", () => {
    const ids = ["quill-chat", "quill-agent", "quill-3-reasoning", "quill-swarm"] as const;
    const overs = ids.map((id) => {
      const def = getModelBenchmark(id);
      const bar = def?.bars[3];
      return def !== null && bar !== undefined ? benchmarkBreakoutOverPct(bar, def.yAxisCap) : -1;
    });
    const expected = [12.4, 16, 26.4, 34];
    expect(overs).toHaveLength(expected.length);
    expected.forEach((value, idx) => {
      expect(overs[idx]).toBeCloseTo(value, 5);
    });
  });
});
