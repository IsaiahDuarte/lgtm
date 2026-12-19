import { describe, expect, it } from "vitest";
import type { DomainEvent } from "../core/events";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { seconds } from "../core/units";
import { PROMOTE_MS, PROMOTE_STEPS, eraFor, eraTransition } from "./era-model";

function stateFor(act: 1 | 2 | 3): GameState {
  const base = createInitialState(1);
  return { ...base, clock: { ...base.clock, act } };
}

describe("era-model", () => {
  it("maps acts 1/2/3 and finale ending state to junior / foreman / org / finale", () => {
    expect(eraFor(stateFor(1))).toBe("junior");
    expect(eraFor(stateFor(2))).toBe("foreman");
    expect(eraFor(stateFor(3))).toBe("org");

    const finale: GameState = {
      ...stateFor(3),
      ending: {
        chosenEndingId: "ending_lgtm_chaos",
        unlockedEndingIds: ["ending_lgtm_chaos"],
        endlessUnlocked: true,
        endlessActive: false,
        reachedAtSec: seconds(120),
      },
    };
    expect(eraFor(finale)).toBe("finale");
  });

  it("never animates on the first frame (loaded mid-act save) or when era stays unchanged", () => {
    const advanceTo2: DomainEvent = {
      type: "ActAdvanced",
      from: 1,
      to: 2,
      careerLevel: "mid",
    };
    expect(eraTransition(null, "foreman", [advanceTo2])).toBeNull();
    expect(eraTransition("foreman", "foreman", [advanceTo2])).toBeNull();
    expect(eraTransition("junior", "foreman", [])).toBeNull();
  });

  it("triggers promote, reorg, and converge only on live transitions", () => {
    const advanceTo2: DomainEvent = { type: "ActAdvanced", from: 1, to: 2, careerLevel: "mid" };
    const hop: DomainEvent = { type: "JobHopCompleted", hopNumber: 1, perkId: "signing_bonus" };
    const advanceTo3: DomainEvent = { type: "ActAdvanced", from: 2, to: 3, careerLevel: "senior" };

    expect(eraTransition("junior", "foreman", [advanceTo2])).toBe("promote");
    expect(eraTransition("foreman", "org", [hop])).toBe("reorg");
    expect(eraTransition("foreman", "org", [advanceTo3])).toBe("reorg");
    expect(eraTransition("org", "finale", [])).toBe("converge");

    expect(PROMOTE_STEPS[0]).toEqual({ beat: "freeze", atMs: 0, phase: "1" });
    expect(PROMOTE_STEPS[PROMOTE_STEPS.length - 1]?.phase).toBe("2");
    expect(PROMOTE_STEPS.every((step) => step.atMs < PROMOTE_MS)).toBe(true);
  });
});
