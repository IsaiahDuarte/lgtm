import { describe, expect, it } from "vitest";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { seconds } from "../core/units";
import { compactUsersText, goalText, shortGoalText } from "./header-view";

function actState(act: 1 | 2 | 3, careerLevel: GameState["clock"]["careerLevel"]): GameState {
  const base = createInitialState(7);
  return {
    ...base,
    clock: { ...base.clock, act, careerLevel },
  };
}

describe("header-view pure formatters (P1-1)", () => {
  it("formats full and short career goal labels without truncating rank", () => {
    expect(goalText(actState(1, "junior"))).toBe("Junior → Mid · 0%");
    expect(shortGoalText(actState(1, "junior"))).toBe("Jr→Mid 0%");
    expect(goalText(actState(2, "mid"))).toBe("Mid → Senior · 0%");
    expect(shortGoalText(actState(2, "mid"))).toBe("Mid→Sr 0%");
    expect(goalText(actState(3, "senior"))).toBe("Senior → Finale · 0%");
    expect(shortGoalText(actState(3, "senior"))).toBe("Sr→Fin 0%");
  });

  it("renders Endless mode as a compact ∞ Endless label", () => {
    const base = actState(3, "senior");
    const endless: GameState = {
      ...base,
      ending: {
        chosenEndingId: "ending_review_true",
        unlockedEndingIds: ["ending_review_true"],
        endlessUnlocked: true,
        endlessActive: true,
        reachedAtSec: seconds(900),
      },
    };
    expect(goalText(endless)).toBe("∞ Endless");
    expect(shortGoalText(endless)).toBe("∞ Endless");
  });

  it("formats compact user capacity alerts for narrow headers", () => {
    expect(compactUsersText(4820, 250, "over")).toBe("⚠ 19×");
    expect(compactUsersText(375, 250, "over")).toBe("⚠ 1.5×");
    expect(compactUsersText(200, 250, "warn")).toBe("80%");
    expect(compactUsersText(100, 0, "over")).toBe("");
  });
});
