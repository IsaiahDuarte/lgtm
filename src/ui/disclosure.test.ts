import { describe, expect, it } from "vitest";
import { createInitialState } from "../core/state";
import { dollars, lessons, xp } from "../core/units";
import {
  clampSelectedCategory,
  isCategoryRevealed,
  quickBuyPicks,
  revealedCategories,
} from "./disclosure";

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

  it("shows no Quick-Buy at second 0, one saving-up pick once earning, all affordable picks", () => {
    expect(quickBuyPicks(base, 3)).toEqual([]);
    const earning = { ...base, currencies: { ...base.currencies, dollars: dollars(1) } };
    expect(quickBuyPicks(earning, 3)).toHaveLength(1);
    const rich = { ...base, currencies: { ...base.currencies, dollars: dollars(1000) } };
    const picks = quickBuyPicks(rich, 3);
    expect(picks.length).toBeGreaterThan(1);
    expect(picks.every((row) => row.affordable)).toBe(true);
  });
});
