import { describe, expect, it } from "vitest";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { seconds, tokens } from "../core/units";
import { buildTierPillModel, projectTierPill } from "./tier-pill-model";
import type { TierSnapshot } from "../core/selectors/tier-selectors";

function withModels(
  unlocked: readonly string[],
  active: string,
  tokenCount = 50,
  patch: Partial<GameState> = {},
): GameState {
  const base = createInitialState(1);
  return {
    ...base,
    currencies: { ...base.currencies, tokens: tokens(tokenCount) },
    model: { ...base.model, activeModelId: active, unlockedModelIds: [...unlocked] },
    ...patch,
  };
}

describe("tier-pill-model", () => {
  it("hides the pill at Act 1 t=0 when only Tab-complete is unlocked", () => {
    const model = buildTierPillModel(createInitialState(1));
    expect(model.pillVisible).toBe(false);
    expect(model.currentName).toBe("Tab-complete");
    expect(model.currentIconId).toBe("tier-starter");
    expect(model.dryCueEligible).toBe(false);
    expect(model.ghost?.name).toBe("Toaster");
    expect(model.ghost?.priceText).toBe("$165");
  });

  it("projects unlocked tiles with compact speed, weight > 1, desktop label, and single ghost tile", () => {
    const state = withModels(["tab-complete", "quill-chat", "quill-agent"], "quill-agent", 50);
    const model = buildTierPillModel(state);
    expect(model.pillVisible).toBe(true);
    expect(model.currentName).toBe("Workstation");
    expect(model.currentIconId).toBe("tier-workhorse");
    expect(model.tiles).toHaveLength(3);

    const [starter, fast, workhorse] = model.tiles;
    expect(starter).toMatchObject({
      role: "starter",
      iconId: "tier-starter",
      weightCompact: "",
      selected: false,
      affordable: true,
    });
    expect(fast).toMatchObject({
      role: "fast",
      iconId: "tier-fast",
      weightCompact: "×1.1",
      selected: false,
      affordable: true,
    });
    expect(workhorse).toMatchObject({
      role: "workhorse",
      iconId: "tier-workhorse",
      speedCompact: "123",
      weightCompact: "×2",
      desktopLabel: "Workstation · 123 tok/s · ×2",
      selected: true,
      affordable: true,
    });
    expect(model.pillAriaLabel).toBe(
      "Model: Workstation, 123 tokens per second, weight 2. Tap to switch.",
    );
    expect(model.ghost).toMatchObject({
      name: "Mainframe",
      upgradeId: "quill_3_reasoning",
      priceText: "$26K",
    });
  });

  it("marks unaffordable tiles and appends dry-tank factual aria copy (never advice)", () => {
    const state = withModels(["tab-complete", "quill-chat", "quill-agent"], "quill-agent", 5);
    const model = buildTierPillModel(state);
    expect(model.dryCueEligible).toBe(true);
    expect(model.tiles.find((t) => t.role === "workhorse")?.affordable).toBe(false);
    expect(model.tiles.find((t) => t.role === "fast")?.affordable).toBe(true);
    expect(model.pillAriaLabel).toBe(
      "Model: Workstation, 123 tokens per second, weight 2. Tap to switch. Workstation needs 9 tokens. Toaster is ready.",
    );
  });

  it("echoes active non-standard stance and renders Finale Flagship as ×∞ / aria maximum", () => {
    const base = createInitialState(1);
    const finale = withModels(
      ["tab-complete", "quill-chat", "quill-agent", "quill-3-reasoning", "quill-swarm"],
      "quill-swarm",
      100,
      {
        v6: { ...base.v6, stance: "ultra" },
        boss: {
          bossId: "act3_the_pr",
          act: 3,
          minigameKind: "the_pr_finale",
          startedAtSec: seconds(0),
          remainingSec: seconds(30),
          durationSec: seconds(60),
          stage: 1,
          totalStages: 3,
          progress: 0,
          target: 10,
          awaitFinaleChoice: false,
        },
      },
    );
    const model = buildTierPillModel(finale);
    expect(model.stanceActive).toBe(true);
    expect(model.isFinaleMax).toBe(true);
    expect(model.ghost).toBeNull();
    const flagship = model.tiles.find((t) => t.role === "flagship");
    expect(flagship?.weightCompact).toBe("×∞");
    expect(flagship?.desktopLabel).toContain("×∞");
    expect(flagship?.ariaLabel).toContain("weight maximum");
    expect(model.pillAriaLabel).toContain("weight maximum");
  });

  it("formats compact speeds >= 1000 and integer weights >= 10 cleanly", () => {
    const snap: TierSnapshot = {
      pillVisible: true,
      current: {
        modelId: "quill-swarm",
        role: "flagship",
        name: "Megacluster",
        brandedName: "Teraflop Megacluster",
        speedTokPerSec: 1714,
        weight: 24,
        tokenCost: tokens(24),
        quirkTag: "Eight of me disagree. Merging.",
        lanes: 8,
        affordable: true,
        selected: true,
        isFinaleMax: false,
      },
      unlocked: [
        {
          modelId: "quill-swarm",
          role: "flagship",
          name: "Megacluster",
          brandedName: "Teraflop Megacluster",
          speedTokPerSec: 1714,
          weight: 24,
          tokenCost: tokens(24),
          quirkTag: "Eight of me disagree. Merging.",
          lanes: 8,
          affordable: true,
          selected: true,
          isFinaleMax: false,
        },
      ],
      nextLocked: null,
      stanceActive: false,
      dryCueEligible: false,
      dryCueReadyName: null,
    };
    const model = projectTierPill(snap);
    expect(model.tiles[0]?.desktopLabel).toBe("Megacluster · 1.7K tok/s · ×24");
  });
});
