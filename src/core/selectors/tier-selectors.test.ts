import { describe, expect, it } from "vitest";
import { MODEL_ID_BY_TIER, TIER_ORDER } from "../content/model-tiers";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { dollars, seconds, tokens } from "../units";
import { getTierSnapshot } from "./tier-selectors";

describe("V7 tier-selectors: getTierSnapshot & MarkDryCueShown", () => {
  it("hides pill at Act 1 t=0 when only Starter is unlocked and exposes Fast as nextLocked", () => {
    const state = createInitialState(1);
    const snap = getTierSnapshot(state);

    expect(snap.pillVisible).toBe(false);
    expect(snap.unlocked).toHaveLength(1);
    expect(snap.current).toMatchObject({
      modelId: "tab-complete",
      role: "starter",
      name: "Tab-complete",
      brandedName: "Tab-complete",
      speedTokPerSec: 7,
      weight: 1,
      tokenCost: 2,
      lanes: 1,
      affordable: true,
      selected: true,
      isFinaleMax: false,
    });
    expect(snap.nextLocked).toEqual({
      modelId: "quill-chat",
      role: "fast",
      name: "Toaster",
      upgradeId: "quill_chat",
      costDollars: 165,
      affordableDollars: false,
    });
    expect(snap.stanceActive).toBe(false);
    expect(snap.dryCueEligible).toBe(false);
    expect(snap.dryCueReadyName).toBeNull();
  });

  it("shows pill once 2+ tiers unlock, orders unlocked by TIER_ORDER, and tracks nextLocked affordability", () => {
    const base = createInitialState(2);
    const state: GameState = {
      ...base,
      currencies: { ...base.currencies, dollars: dollars(15_000), tokens: tokens(20) },
      model: {
        ...base.model,
        activeModelId: "quill-chat",
        availableModelIds: ["tab-complete", "quill-chat", "quill-agent"],
        unlockedModelIds: ["quill-chat", "tab-complete"],
      },
      v6: { ...base.v6, stance: "yolo" },
    };

    const snap = getTierSnapshot(state);
    expect(snap.pillVisible).toBe(true);
    expect(snap.unlocked.map((t) => t.role)).toEqual(["starter", "fast"]);
    expect(snap.current.role).toBe("fast");
    expect(snap.current.name).toBe("Toaster");
    expect(snap.current.brandedName).toBe("Teraflop Toaster");
    expect(snap.stanceActive).toBe(true);
    // Career-locked in Act 1 even with $15K in the bank.
    expect(snap.nextLocked).toEqual({
      modelId: "quill-agent",
      role: "workhorse",
      name: "Workstation",
      upgradeId: "quill_agent",
      costDollars: 14_000,
      affordableDollars: false,
    });
    const act2Snap = getTierSnapshot({
      ...state,
      clock: { ...state.clock, act: 2, careerLevel: "mid" },
      upgrades: { ...state.upgrades, tools: { quill_chat: 1 } },
    });
    expect(act2Snap.nextLocked?.affordableDollars).toBe(true);
  });

  it("returns nextLocked=null when all 5 tiers are unlocked and flags isFinaleMax during The PR", () => {
    const base = createInitialState(3);
    const allIds = TIER_ORDER.map((role) => MODEL_ID_BY_TIER[role]);
    const finale: GameState = {
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior" },
      model: {
        ...base.model,
        activeModelId: "quill-swarm",
        availableModelIds: allIds,
        unlockedModelIds: allIds,
      },
      boss: {
        bossId: "act3_the_pr",
        act: 3,
        minigameKind: "the_pr_finale",
        startedAtSec: seconds(3000),
        remainingSec: seconds(60),
        durationSec: seconds(60),
        stage: 1,
        totalStages: 5,
        progress: 0,
        target: 10,
        awaitFinaleChoice: true,
      },
    };

    const snap = getTierSnapshot(finale);
    expect(snap.unlocked.map((t) => t.role)).toEqual(TIER_ORDER);
    expect(snap.nextLocked).toBeNull();
    expect(snap.current.isFinaleMax).toBe(true);
    expect(snap.current.lanes).toBe(2);
  });

  it("gates dryCueEligible cleanly, picks highest affordable tier name, and persists MarkDryCueShown", () => {
    const base = createInitialState(4);
    const dryOnHeavy: GameState = {
      ...base,
      clock: { ...base.clock, act: 2, careerLevel: "mid" },
      currencies: { ...base.currencies, tokens: tokens(6) },
      model: {
        ...base.model,
        activeModelId: "quill-3-reasoning",
        availableModelIds: ["tab-complete", "quill-chat", "quill-3-reasoning"],
        unlockedModelIds: ["tab-complete", "quill-chat", "quill-3-reasoning"],
        dryCueShown: false,
      },
    };

    const snapDry = getTierSnapshot(dryOnHeavy);
    expect(snapDry.current.affordable).toBe(false);
    expect(snapDry.dryCueEligible).toBe(true);
    expect(snapDry.dryCueReadyName).toBe("Toaster");

    // When completely out of tokens (0 < 2), no cheaper tier is ready.
    const boneDry = getTierSnapshot({
      ...dryOnHeavy,
      currencies: { ...dryOnHeavy.currencies, tokens: tokens(0) },
    });
    expect(boneDry.dryCueEligible).toBe(false);
    expect(boneDry.dryCueReadyName).toBeNull();

    // MarkDryCueShown sets dryCueShown=true, emits zero events, and is idempotent.
    const marked = step(dryOnHeavy, { type: "MarkDryCueShown" });
    expect(marked.events).toEqual([]);
    expect(marked.state.model.dryCueShown).toBe(true);
    expect(getTierSnapshot(marked.state).dryCueEligible).toBe(false);
    expect(getTierSnapshot(marked.state).dryCueReadyName).toBe("Toaster");

    const markedAgain = step(marked.state, { type: "MarkDryCueShown" });
    expect(markedAgain.events).toEqual([]);
    expect(markedAgain.state).toBe(marked.state);

    // dryCueShown persists across Job Hop.
    const readyToHop: GameState = {
      ...marked.state,
      jobHopOffer: {
        fromAct: 2,
        toAct: 3,
        perkChoices: ["signing_bonus"],
        offeredAtSec: seconds(1200),
      },
    };
    const hopped = step(readyToHop, { type: "JobHop", perkId: "signing_bonus" });
    expect(hopped.state.model.dryCueShown).toBe(true);
  });
});
