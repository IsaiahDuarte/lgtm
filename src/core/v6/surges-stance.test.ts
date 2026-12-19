import { describe, expect, it } from "vitest";
import {
  effectiveBugChance,
  effectiveHunkCredit,
  effectivePromptTokenCost,
  effectiveStreamDurationSec,
  hunkAcceptBountyDollars,
} from "../formulas";
import { effectiveSurgeUsersMultiplier, effectiveV6CritChance } from "../formulas-v6";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { dollars, lessons, ratio, seconds, users } from "../units";
import { maybeTriggerSurgeOnShip } from "./surges";

function makeAct2AgentState(seed = 19): GameState {
  const base = createInitialState(seed);
  return {
    ...base,
    clock: { ...base.clock, act: 2, careerLevel: "mid", elapsedSec: seconds(300) },
    model: {
      ...base.model,
      activeModelId: "quill-agent",
      availableModelIds: ["tab-complete", "quill-chat", "quill-agent"],
      unlockedModelIds: ["tab-complete", "quill-chat", "quill-agent"],
    },
    product: { ...base.product, users: users(500), dollarsPerSec: dollars(25) },
    currencies: { ...base.currencies, lessons: lessons(20) },
    editor: { ...base.editor, comboCount: 25 },
  };
}

describe("P1-3 Viral Surges & P1-4 Prompt Strategy Cards", () => {
  it("triggers Front Page surge, supports Autoscale up to level 3, rotates roasts, and ends cleanly", () => {
    let frontPageState: GameState | null = null;
    for (let seed = 1; seed <= 200; seed += 1) {
      const s = makeAct2AgentState(seed);
      const res = maybeTriggerSurgeOnShip(s, 0);
      if (res.events.some((e) => e.type === "SurgeStarted" && e.kind === "front_page")) {
        frontPageState = res.state;
        break;
      }
    }
    expect(frontPageState).not.toBeNull();
    if (frontPageState === null) return;

    const baseMult = effectiveSurgeUsersMultiplier(frontPageState);
    expect(baseMult).toBeGreaterThan(1);

    // Autoscale level 1 -> 2 -> 3 with 2s cooldown
    const s1 = step(frontPageState, { type: "AutoscaleSurge" });
    expect(s1.events.some((e) => e.type === "SurgeAutoscaled" && e.level === 1)).toBe(true);
    expect(effectiveSurgeUsersMultiplier(s1.state)).toBeGreaterThan(baseMult);

    const tooSoon = step(s1.state, { type: "AutoscaleSurge" });
    expect(tooSoon.events[0]?.type).toBe("CommandRejected");

    const afterWait1 = step(s1.state, { type: "Tick", dt: seconds(4.5) });
    expect(afterWait1.state.v6.surge.active?.roastSeq).toBeGreaterThan(
      s1.state.v6.surge.active?.roastSeq ?? -1,
    );

    const s2 = step(afterWait1.state, { type: "AutoscaleSurge" });
    expect(s2.events.some((e) => e.type === "SurgeAutoscaled" && e.level === 2)).toBe(true);

    const afterWait2 = step(s2.state, { type: "Tick", dt: seconds(2.5) });
    const s3 = step(afterWait2.state, { type: "AutoscaleSurge" });
    expect(s3.events.some((e) => e.type === "SurgeAutoscaled" && e.level === 3)).toBe(true);
    expect(effectiveSurgeUsersMultiplier(s3.state)).toBeCloseTo(10, 1);

    const ended = step(s3.state, { type: "Tick", dt: seconds(50) });
    expect(ended.state.v6.surge.active).toBeNull();
    expect(ended.events.some((e) => e.type === "SurgeEnded" && e.kind === "front_page")).toBe(true);
    // Completing Front Page at autoscale 3 drops the front-page sticker!
    expect(ended.state.v6.stickers.owned).toContain("front-page");
  });

  it("triggers Product Hunt #1 instant cash jackpot on clean high-combo ships", () => {
    let triggered = false;
    for (let seed = 1; seed <= 200; seed += 1) {
      const s = makeAct2AgentState(seed);
      const res = maybeTriggerSurgeOnShip(s, 0);
      const started = res.events.find(
        (e) => e.type === "SurgeStarted" && e.kind === "product_hunt",
      );
      const ended = res.events.find((e) => e.type === "SurgeEnded" && e.kind === "product_hunt");
      if (started !== undefined && ended?.type === "SurgeEnded") {
        triggered = true;
        expect(ended.dollarsGained).toBeGreaterThan(0);
        expect(res.state.currencies.dollars).toBeGreaterThan(s.currencies.dollars);
        expect(res.state.v6.surge.active).toBeNull();
        break;
      }
    }
    expect(triggered).toBe(true);
  });

  it("handles Influencer Bug lean_in, patch, and timeout auto-patch", () => {
    let surgeState: GameState | null = null;
    for (let seed = 1; seed <= 100; seed += 1) {
      const s = makeAct2AgentState(seed);
      const res = maybeTriggerSurgeOnShip(s, 1);
      if (res.events.some((e) => e.type === "SurgeStarted" && e.kind === "influencer_bug")) {
        surgeState = res.state;
        break;
      }
    }
    expect(surgeState).not.toBeNull();
    if (surgeState === null) return;

    const leaned = step(surgeState, { type: "ResolveInfluencerBug", choice: "lean_in" });
    expect(leaned.state.product.users).toBeGreaterThan(surgeState.product.users);
    expect(leaned.state.currencies.lessons).toBeLessThan(surgeState.currencies.lessons);
    expect(leaned.events.some((e) => e.type === "SurgeChoiceMade" && e.choice === "lean_in")).toBe(
      true,
    );

    const patched = step(surgeState, { type: "ResolveInfluencerBug", choice: "patch" });
    expect(patched.state.currencies.xp).toBeGreaterThan(surgeState.currencies.xp);
    expect(patched.state.currencies.lessons).toBeGreaterThan(surgeState.currencies.lessons);

    const timedOut = step(surgeState, { type: "Tick", dt: seconds(25) });
    expect(timedOut.state.v6.surge.active).toBeNull();
    expect(timedOut.events.some((e) => e.type === "SurgeChoiceMade" && e.auto)).toBe(true);
  });

  it("applies Prompt Strategy Card modifiers cleanly without blocking normal prompting", () => {
    const base = makeAct2AgentState(5);
    const stdBug = effectiveBugChance(base);
    const stdDur = effectiveStreamDurationSec(base);
    const stdCost = effectivePromptTokenCost(base);
    const stdCredit = effectiveHunkCredit(base);
    const stdBounty = hunkAcceptBountyDollars(base, true);
    const stdCrit = effectiveV6CritChance(base, ratio(0.09));

    const careful = step(base, { type: "SetPromptStance", stance: "careful" });
    expect(
      careful.events.some((e) => e.type === "PromptStanceChanged" && e.stance === "careful"),
    ).toBe(true);
    expect(careful.state.v6.riskPolicy).toBe("careful");
    expect(effectiveBugChance(careful.state)).toBeLessThan(stdBug);
    expect(effectiveStreamDurationSec(careful.state)).toBeGreaterThan(stdDur);

    const ultra = step(careful.state, { type: "SetPromptStance", stance: "ultra" });
    expect(ultra.state.v6.riskPolicy).toBe("balanced");
    expect(effectivePromptTokenCost(ultra.state)).toBe(stdCost * 2);
    expect(effectiveHunkCredit(ultra.state)).toBe(stdCredit * 2);
    expect(effectiveV6CritChance(ultra.state, ratio(0.09))).toBeCloseTo(stdCrit + 0.08, 4);

    const yolo = step(ultra.state, { type: "SetPromptStance", stance: "yolo" });
    expect(yolo.state.v6.riskPolicy).toBe("yolo");
    expect(effectiveStreamDurationSec(yolo.state)).toBeLessThan(stdDur);
    expect(effectiveBugChance(yolo.state)).toBeGreaterThan(stdBug);
    expect(hunkAcceptBountyDollars(yolo.state, true)).toBeGreaterThan(stdBounty);

    // Prompting still succeeds normally under every stance.
    const prompted = step(yolo.state, { type: "Prompt" });
    expect(prompted.events.some((e) => e.type === "HunkStreamed")).toBe(true);
  });
});
