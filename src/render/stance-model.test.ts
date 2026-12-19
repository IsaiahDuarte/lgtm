import { describe, expect, it } from "vitest";
import { PROMPT_STANCES } from "../core/content/v6/prompt-stances";
import type { StanceView } from "../core/selectors/v6-selectors";
import { buildStanceKey, cardTarget, nextStance } from "./stance-model";

function stanceView(patch: Partial<StanceView> = {}): StanceView {
  return {
    unlocked: true,
    current: "standard",
    options: PROMPT_STANCES,
    tokensFull: false,
    ...patch,
  };
}

describe("stance-model", () => {
  it("shows only when unlocked and in a Prompt-family dock focus", () => {
    expect(buildStanceKey(stanceView({ unlocked: false }), "prompt").visible).toBe(false);
    expect(buildStanceKey(stanceView(), "prompt").visible).toBe(true);
    expect(buildStanceKey(stanceView(), "streaming").visible).toBe(true);
    expect(buildStanceKey(stanceView(), "limited").visible).toBe(true);
    expect(buildStanceKey(stanceView(), "lgtm").visible).toBe(false);
    expect(buildStanceKey(stanceView(), null).visible).toBe(false);
  });

  it("cycles Standard -> Careful -> ULTRATHINK -> YOLO -> Standard and toggles cards back to Standard", () => {
    expect(nextStance(stanceView({ current: "standard" }))).toBe("careful");
    expect(nextStance(stanceView({ current: "careful" }))).toBe("ultra");
    expect(nextStance(stanceView({ current: "ultra" }))).toBe("yolo");
    expect(nextStance(stanceView({ current: "yolo" }))).toBe("standard");

    expect(cardTarget("standard", "ultra")).toBe("ultra");
    expect(cardTarget("ultra", "ultra")).toBe("standard");
    expect(cardTarget("careful", "yolo")).toBe("yolo");
  });

  it("builds phone copy, 3 non-standard wide cards, position dots and ready flag", () => {
    const standard = buildStanceKey(stanceView({ tokensFull: true }), "prompt");
    expect(standard.shortLabel).toBe("STANCE");
    expect(standard.effect).toBe("tap to pick");
    expect(standard.position).toBe(0);
    expect(standard.isReady).toBe(true);
    expect(standard.cards).toHaveLength(3);
    expect(standard.cards.every((card) => !card.isPressed)).toBe(true);

    const ultra = buildStanceKey(stanceView({ current: "ultra" }), "prompt");
    expect(ultra.shortLabel).toBe("ULTRA");
    expect(ultra.position).toBe(2);
    expect(ultra.ariaLabel).toContain("ULTRATHINK");
    expect(ultra.cards.find((card) => card.stance === "ultra")?.isPressed).toBe(true);
  });
});
