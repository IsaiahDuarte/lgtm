import { describe, expect, it } from "vitest";
import { createInitialState } from "./core/state";
import type { GameState } from "./core/state";
import { seconds } from "./core/units";
import { nextUnlockedModelId } from "./main-nav";

function withUnlocked(unlocked: readonly string[], active: string): GameState {
  const base = createInitialState(1);
  return {
    ...base,
    model: { ...base.model, activeModelId: active, unlockedModelIds: [...unlocked] },
  };
}

describe("nextUnlockedModelId (M shortcut)", () => {
  it("returns null when fewer than 2 tiers are unlocked", () => {
    expect(nextUnlockedModelId(createInitialState(1))).toBeNull();
  });

  it("cycles through unlocked tiers in canonical order and wraps back to Starter", () => {
    const unlocked = ["tab-complete", "quill-chat", "quill-agent"];
    expect(nextUnlockedModelId(withUnlocked(unlocked, "tab-complete"))).toBe("quill-chat");
    expect(nextUnlockedModelId(withUnlocked(unlocked, "quill-chat"))).toBe("quill-agent");
    expect(nextUnlockedModelId(withUnlocked(unlocked, "quill-agent"))).toBe("tab-complete");
  });

  it("locks cycling during the Finale Flagship boss", () => {
    const base = withUnlocked(["tab-complete", "quill-chat", "quill-swarm"], "quill-swarm");
    const finale: GameState = {
      ...base,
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
    };
    expect(nextUnlockedModelId(finale)).toBeNull();
  });
});
