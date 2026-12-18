import { describe, expect, it } from "vitest";
import { selectNextUp, selectSpotlight } from "./career-badges-next";
import type { BadgesOverview, BadgeTileModel } from "./career-model";

function makeTile(overrides: Partial<BadgeTileModel> & { id: string }): BadgeTileModel {
  return {
    act: 1,
    category: "shipping",
    title: overrides.id,
    description: "desc",
    tip: "tip",
    iconId: "rocket",
    unlocked: false,
    isSecret: false,
    isMasked: false,
    isNew: false,
    progress: { current: 0, target: 10, ratio: 0, text: "0/10" },
    ...overrides,
  };
}

function makeOverview(badges: readonly BadgeTileModel[]): BadgesOverview {
  return {
    unlockedCount: badges.filter((b) => b.unlocked).length,
    totalCount: badges.length,
    pct: 0,
    summaryText: "",
    shelves: [
      {
        category: "shipping",
        label: "Shipping",
        iconId: "rocket",
        unlockedCount: badges.filter((b) => b.unlocked).length,
        totalCount: badges.length,
        badges,
      },
    ],
  };
}

describe("career-badges-next", () => {
  it("orders next-up by ratio desc then target asc, excluding unlocked/secret/masked/zero", () => {
    const overview = makeOverview([
      makeTile({ id: "zero", progress: { current: 0, target: 5, ratio: 0, text: "0/5" } }),
      makeTile({
        id: "unlocked",
        unlocked: true,
        progress: { current: 5, target: 5, ratio: 1, text: "5/5" },
      }),
      makeTile({
        id: "secret",
        isSecret: true,
        isMasked: true,
        progress: { current: 9, target: 10, ratio: 0.9, text: "9/10" },
      }),
      makeTile({
        id: "half-big",
        progress: { current: 50, target: 100, ratio: 0.5, text: "50/100" },
      }),
      makeTile({
        id: "half-small",
        progress: { current: 5, target: 10, ratio: 0.5, text: "5/10" },
      }),
      makeTile({ id: "close", progress: { current: 8, target: 10, ratio: 0.8, text: "8/10" } }),
      makeTile({ id: "early", progress: { current: 1, target: 10, ratio: 0.1, text: "1/10" } }),
    ]);

    expect(selectNextUp(overview, 3).map((b) => b.id)).toEqual(["close", "half-small", "half-big"]);
    expect(selectNextUp(overview, 0)).toEqual([]);
  });

  it("picks the first newly unlocked badge for spotlight and counts extras", () => {
    const empty = makeOverview([makeTile({ id: "a", unlocked: true, isNew: false })]);
    expect(selectSpotlight(empty)).toBeNull();

    const multi = makeOverview([
      makeTile({ id: "old", unlocked: true, isNew: false }),
      makeTile({ id: "fresh1", unlocked: true, isNew: true }),
      makeTile({ id: "fresh2", unlocked: true, isNew: true }),
      makeTile({ id: "fresh3", unlocked: true, isNew: true }),
    ]);
    const spot = selectSpotlight(multi);
    expect(spot?.primary.id).toBe("fresh1");
    expect(spot?.extraCount).toBe(2);
  });
});
