import { describe, expect, it } from "vitest";
import { createInitialState } from "../core/state";
import { lessons, xp } from "../core/units";
import { clampSelectedCategory, isCategoryRevealed, revealedCategories } from "./disclosure";

describe("progressive disclosure", () => {
  const base = createInitialState(1);

  it("reveals only Tools at second 0", () => {
    expect(revealedCategories(base)).toEqual(["tools"]);
  });

  it("reveals Skills with XP and Practices with Lessons", () => {
    const state = { ...base, currencies: { ...base.currencies, xp: xp(5), lessons: lessons(1) } };
    expect(isCategoryRevealed(state, "skills")).toBe(true);
    expect(isCategoryRevealed(state, "practices")).toBe(true);
  });

  it("reveals a category once something in it is owned", () => {
    const state = { ...base, upgrades: { ...base.upgrades, skills: { bug_sense: 1 } } };
    expect(isCategoryRevealed(state, "skills")).toBe(true);
  });

  it("clamps a hidden selected category back to Tools (e.g. after slot switch or reset)", () => {
    expect(clampSelectedCategory(base, "skills")).toBe("tools");
    expect(clampSelectedCategory(base, "practices")).toBe("tools");
    const withXp = { ...base, currencies: { ...base.currencies, xp: xp(10) } };
    expect(clampSelectedCategory(withXp, "skills")).toBe("skills");
    expect(clampSelectedCategory(withXp, "practices")).toBe("tools");
  });
});
