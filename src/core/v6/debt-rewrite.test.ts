import { describe, expect, it } from "vitest";
import { effectiveDebtSpeedMultiplier, effectiveRewriteThroughputMultiplier } from "../formulas-v6";
import { jobHop } from "../progression/job-hop";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { ratio, seconds } from "../units";
import { applyTechDebtDelta } from "./tech-debt";

function makeAct2DebtState(level01 = 0): GameState {
  const base = createInitialState(17);
  return {
    ...base,
    clock: { ...base.clock, act: 2, careerLevel: "mid", elapsedSec: seconds(400) },
    v6: {
      ...base.v6,
      debt: { level01: ratio(level01), rewriteStacks: 0, rewriteAnnounced: level01 >= 1 },
    },
  };
}

describe("P1-5 Tech Debt Meter -> The Rewrite", () => {
  it("accrues tech debt, applies speed tax, emits 10% step crossings, and emits RewriteAvailable at 100%", () => {
    const base = makeAct2DebtState(0);
    expect(effectiveDebtSpeedMultiplier(base)).toBe(1);

    const step1 = applyTechDebtDelta(base, 0.12);
    expect(step1.state.v6.debt.level01).toBeCloseTo(0.12, 4);
    expect(step1.events.some((e) => e.type === "TechDebtChanged" && e.stepPct === 10)).toBe(true);
    expect(effectiveDebtSpeedMultiplier(step1.state)).toBeLessThan(1);

    const full = applyTechDebtDelta(step1.state, 0.95);
    expect(full.state.v6.debt.level01).toBe(1);
    expect(full.events.some((e) => e.type === "RewriteAvailable")).toBe(true);
  });

  it("runs The Rewrite 30s minigame, completes early on target smashes, clears debt, and stacks x1.5 throughput", () => {
    const locked = step(makeAct2DebtState(0.5), { type: "StartRewrite" });
    expect(locked.events[0]).toEqual({
      type: "CommandRejected",
      commandType: "StartRewrite",
      reason: "v6_locked",
    });

    const ready = makeAct2DebtState(1);
    const started = step(ready, { type: "StartRewrite" });
    expect(started.events.some((e) => e.type === "RewriteStarted")).toBe(true);
    expect(started.state.v6.rewrite?.blocks).toHaveLength(8);
    expect(started.state.v6.rewrite?.target).toBe(started.state.v6.rewrite?.blocks.length);

    // Economy tick is paused during Rewrite while countdown advances.
    const ticked = step(started.state, { type: "Tick", dt: seconds(2) });
    expect(ticked.state.v6.rewrite?.remainingSec).toBeCloseTo(28, 3);

    // Smash blocks until target (8) matches all rendered tiles.
    let current = ticked.state;
    let completedEvent = null;
    for (let idx = 0; idx < 8 && current.v6.rewrite !== null; idx += 1) {
      while (current.v6.rewrite !== null && (current.v6.rewrite.blocks[idx]?.hitsLeft ?? 0) > 0) {
        const res = step(current, { type: "SmashRewriteBlock", blockIndex: idx });
        current = res.state;
        const done = res.events.find((e) => e.type === "RewriteCompleted");
        if (done !== undefined) completedEvent = done;
      }
    }

    expect(current.v6.rewrite).toBeNull();
    expect(current.v6.debt.level01).toBe(0);
    expect(current.v6.debt.rewriteStacks).toBe(1);
    expect(effectiveRewriteThroughputMultiplier(current)).toBeCloseTo(1.5, 4);
    expect(completedEvent).toEqual({
      type: "RewriteCompleted",
      success: true,
      stacks: 1,
      throughputMult: 1.5,
    });
    expect(current.v6.stickers.owned).toContain("rewrote-in-rust");
  });

  it("resets debt to 50% on timeout failure and preserves rewriteStacks across Job Hop", () => {
    const started = step(makeAct2DebtState(1), { type: "StartRewrite" });
    const timedOut = step(started.state, { type: "Tick", dt: seconds(35) });
    expect(timedOut.state.v6.rewrite).toBeNull();
    expect(timedOut.state.v6.debt.level01).toBeCloseTo(0.5, 4);
    expect(timedOut.state.v6.debt.rewriteStacks).toBe(0);
    expect(timedOut.events.some((e) => e.type === "RewriteCompleted" && !e.success)).toBe(true);

    const hopState: GameState = {
      ...makeAct2DebtState(0.8),
      jobHopOffer: {
        fromAct: 2,
        toAct: 3,
        offeredAtSec: seconds(500),
        perkChoices: ["signing_bonus"],
      },
      v6: {
        ...makeAct2DebtState(0.8).v6,
        debt: { level01: ratio(0.8), rewriteStacks: 2, rewriteAnnounced: false },
      },
    };
    const hopped = jobHop(hopState, "signing_bonus");
    expect(hopped.state.v6.debt.level01).toBe(0);
    expect(hopped.state.v6.debt.rewriteStacks).toBe(2);
  });
});
