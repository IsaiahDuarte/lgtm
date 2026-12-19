import { describe, expect, it } from "vitest";
import { getUpgradeDef } from "../core/content/catalog";
import { getAct1Upgrade } from "../core/content/upgrades";
import type { UpgradeDef } from "../core/content/schemas";
import type { UpgradeCategory } from "../core/domain-types";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { dollars, lessons, xp } from "../core/units";
import {
  affordableCount,
  buildUpgradeRow,
  buildUpgradeRows,
  buyAllPlan,
  categoryDefs,
  currencyBalance,
  etaSec,
  incomeRate,
  isMaxed,
  isUnlocked,
  nextBuy,
  nextBuyInCategory,
  topQuickBuys,
  upgradeCost,
  upgradeLevel,
} from "./upgrade-model";

interface Setup {
  readonly dollars?: number;
  readonly xp?: number;
  readonly lessons?: number;
  readonly dollarsPerSec?: number;
  readonly tools?: Readonly<Record<string, number>>;
  readonly skills?: Readonly<Record<string, number>>;
  readonly practices?: Readonly<Record<string, number>>;
}

function makeState(setup: Setup = {}): GameState {
  const base = createInitialState(1);
  return {
    ...base,
    currencies: {
      ...base.currencies,
      dollars: dollars(setup.dollars ?? 0),
      xp: xp(setup.xp ?? 0),
      lessons: lessons(setup.lessons ?? 0),
    },
    product: { ...base.product, dollarsPerSec: dollars(setup.dollarsPerSec ?? 0) },
    upgrades: {
      ...base.upgrades,
      tools: setup.tools ?? {},
      skills: setup.skills ?? {},
      practices: setup.practices ?? {},
    },
  };
}

function def(id: string): UpgradeDef {
  const found = getAct1Upgrade(id);
  if (!found) throw new Error(`missing upgrade ${id}`);
  return found;
}

const CATEGORIES: readonly UpgradeCategory[] = ["tools", "skills", "practices"];

describe("upgradeCost", () => {
  it("returns the rounded base cost (min 1) at level 0", () => {
    expect(upgradeCost({ baseCost: 12, costGrowth: 1.45 }, 0)).toBe(12);
    expect(upgradeCost({ baseCost: 0.2, costGrowth: 2 }, 0)).toBe(1);
    expect(upgradeCost({ baseCost: 12.6, costGrowth: 1.45 }, 0)).toBe(13);
  });

  it("follows round(baseCost * growth^level) for later levels", () => {
    expect(upgradeCost({ baseCost: 12, costGrowth: 1.45 }, 1)).toBe(Math.round(12 * 1.45));
    expect(upgradeCost({ baseCost: 12, costGrowth: 1.45 }, 3)).toBe(Math.round(12 * 1.45 ** 3));
  });

  it("always increases by at least 1 per level", () => {
    const costs = [0, 1, 2, 3, 4, 5].map((level) =>
      upgradeCost({ baseCost: 2, costGrowth: 1.1 }, level),
    );
    for (let index = 1; index < costs.length; index += 1) {
      expect(costs[index] ?? 0).toBeGreaterThan(costs[index - 1] ?? 0);
    }
  });

  it("stays flat when growth is <= 1", () => {
    expect(upgradeCost({ baseCost: 75, costGrowth: 1 }, 4)).toBe(75);
    expect(upgradeCost({ baseCost: 75, costGrowth: 0.5 }, 2)).toBe(75);
  });
});

describe("balances and rates", () => {
  it("reads each currency balance", () => {
    const state = makeState({ dollars: 10, xp: 20, lessons: 3 });
    expect(currencyBalance(state, "dollars")).toBe(10);
    expect(currencyBalance(state, "xp")).toBe(20);
    expect(currencyBalance(state, "lessons")).toBe(3);
  });

  it("only dollars have passive income", () => {
    const state = makeState({ dollarsPerSec: 4 });
    expect(incomeRate(state, "dollars")).toBe(4);
    expect(incomeRate(state, "xp")).toBe(0);
    expect(incomeRate(state, "lessons")).toBe(0);
  });

  it("computes eta, 0 when affordable and null without income", () => {
    expect(etaSec(100, 40, 2)).toBe(30);
    expect(etaSec(100, 140, 0)).toBe(0);
    expect(etaSec(100, 40, 0)).toBeNull();
    expect(etaSec(100, 40, Number.NaN)).toBeNull();
  });
});

describe("unlock and max state", () => {
  it("locks upgrades whose prerequisite is not owned", () => {
    const state = makeState();
    expect(isUnlocked(state, def("pro_plan"))).toBe(false);
    expect(isUnlocked(makeState({ tools: { plus_plan: 1 } }), def("pro_plan"))).toBe(true);
    expect(isUnlocked(state, def("context_boost"))).toBe(true);
  });

  it("locks by act and career level", () => {
    const base = makeState();
    const act2: UpgradeDef = { ...def("context_boost"), act: 2 };
    const mid: UpgradeDef = { ...def("context_boost"), requiredCareerLevel: "mid" };
    expect(isUnlocked(base, act2)).toBe(false);
    expect(buildUpgradeRow(base, act2).lockReason).toBe("Act 2");
    expect(buildUpgradeRow(base, mid).lockReason).toBe("Mid level");
    const promoted: GameState = { ...base, clock: { ...base.clock, act: 2, careerLevel: "mid" } };
    expect(isUnlocked(promoted, act2)).toBe(true);
    expect(isUnlocked(promoted, mid)).toBe(true);
  });

  it("locks model upgrades until the model drop is available", () => {
    const heavy = getUpgradeDef("quill_3_reasoning");
    expect(heavy).toBeDefined();
    if (!heavy) return;
    const base = makeState({ dollars: 50_000, tools: { quill_agent: 1 } });
    const act2: GameState = { ...base, clock: { ...base.clock, act: 2, careerLevel: "mid" } };
    expect(buildUpgradeRow(act2, heavy)).toMatchObject({ locked: true, lockReason: "Ship 30 PRs" });
    const avail = [...act2.model.availableModelIds, "quill-3-reasoning"] as const;
    const dropped: GameState = { ...act2, model: { ...act2.model, availableModelIds: avail } };
    expect(buildUpgradeRow(dropped, heavy)).toMatchObject({ locked: false, affordable: true });
  });

  it("names the missing prerequisite", () => {
    expect(buildUpgradeRow(makeState(), def("pro_plan")).lockReason).toBe("Needs Plus Plan");
  });

  it("detects maxed upgrades and owned levels", () => {
    const state = makeState({ tools: { auto_commit: 1, context_boost: 2 } });
    expect(isMaxed(state, def("auto_commit"))).toBe(true);
    expect(isMaxed(state, def("context_boost"))).toBe(false);
    expect(upgradeLevel(state, def("context_boost"))).toBe(2);
  });
});

describe("buildUpgradeRows", () => {
  it("contains every catalog entry of the category", () => {
    for (const cat of CATEGORIES) {
      expect(buildUpgradeRows(makeState(), cat)).toHaveLength(categoryDefs(cat, 1).length);
    }
  });

  it("sorts affordable (cheapest first) → saving up (cheapest first) → locked → maxed", () => {
    const state = makeState({ dollars: 40, tools: { auto_commit: 1 } });
    const rows = buildUpgradeRows(state, "tools");
    const rank = { yes: 0, no: 1, locked: 2, maxed: 3 };
    for (let index = 1; index < rows.length; index += 1) {
      const prev = rows[index - 1];
      const row = rows[index];
      if (!prev || !row) continue;
      expect(rank[row.status]).toBeGreaterThanOrEqual(rank[prev.status]);
      if (row.status === prev.status && row.status !== "maxed") {
        expect(row.cost).toBeGreaterThanOrEqual(prev.cost);
      }
    }
    expect(rows[0]?.status).toBe("yes");
    expect(rows.at(-1)?.status).toBe("maxed");
  });

  it("fills copy, effect text, progress and eta", () => {
    const cost = upgradeCost(def("context_boost"), 0);
    const half = cost / 2;
    const state = makeState({ dollars: half, dollarsPerSec: 1 });
    const row = buildUpgradeRow(state, def("context_boost"));
    expect(row.name).toBe("Context Boost");
    expect(row.effectText).toBe("+1 diff line, bigger LGTM pay");
    expect(row.flavor.length).toBeGreaterThan(0);
    expect(row.status).toBe("no");
    expect(row.progress).toBeCloseTo(0.5);
    expect(row.etaSec).toBe(Math.ceil(cost - half));
  });

  it("marks affordable rows with progress 1 and eta 0", () => {
    const row = buildUpgradeRow(makeState({ dollars: 12 }), def("context_boost"));
    expect(row.affordable).toBe(true);
    expect(row.progress).toBe(1);
    expect(row.etaSec).toBe(0);
  });

  it("gives locked rows no eta and zero progress, maxed rows progress 1", () => {
    const locked = buildUpgradeRow(makeState({ dollars: 1e6 }), def("pro_plan"));
    expect(locked.locked).toBe(true);
    expect(locked.affordable).toBe(false);
    expect(locked.progress).toBe(0);
    expect(locked.etaSec).toBeNull();
    const maxed = buildUpgradeRow(makeState({ tools: { auto_commit: 1 } }), def("auto_commit"));
    expect(maxed.status).toBe("maxed");
    expect(maxed.progress).toBe(1);
  });

  it("has no eta for xp and lessons", () => {
    const rows = buildUpgradeRows(makeState(), "skills").filter((row) => row.status === "no");
    expect(rows.every((row) => row.etaSec === null)).toBe(true);
  });
});

describe("next buy, quick buys and counts", () => {
  it("counts affordable upgrades", () => {
    expect(affordableCount(makeState(), "tools")).toBe(0);
    const open = categoryDefs("tools", 1).filter(
      (i) => i.prerequisiteId === undefined && upgradeCost(i, 0) <= 30,
    );
    expect(affordableCount(makeState({ dollars: 30 }), "tools")).toBe(open.length);
  });

  it("picks the cheapest affordable item in a category", () => {
    const row = nextBuyInCategory(makeState({ dollars: 30 }), "tools");
    expect(row?.def.id).toBe("context_boost");
    expect(row?.affordable).toBe(true);
  });

  it("falls back to the closest-to-affordable item", () => {
    const row = nextBuyInCategory(makeState({ dollars: 6 }), "tools");
    expect(row?.def.id).toBe("context_boost");
    expect(row?.affordable).toBe(false);
  });

  it("returns null when nothing is buyable", () => {
    const tools = Object.fromEntries(categoryDefs("tools").map((d) => [d.id, d.maxLevel]));
    expect(nextBuyInCategory(makeState({ tools }), "tools")).toBeNull();
  });

  it("ranks quick buys across categories, first equals nextBuy", () => {
    const state = makeState({ dollars: 30, lessons: 5 });
    const quick = topQuickBuys(state, 3);
    expect(quick).toHaveLength(3);
    expect(quick[0]?.def.id).toBe(nextBuy(state)?.def.id);
    expect(quick.slice(0, 2).every((row) => row.affordable)).toBe(true);
    expect(topQuickBuys(state, 0)).toHaveLength(0);
  });

  it("limits the next buy to the given categories", () => {
    const state = makeState({ lessons: 500 });
    expect(nextBuy(state)?.def.category).not.toBe("tools");
    expect(nextBuy(state, ["tools"])?.def.category).toBe("tools");
    expect(nextBuy(state, [])).toBeNull();
  });
});

describe("buyAllPlan", () => {
  it("is empty when nothing is affordable", () => {
    expect(buyAllPlan(makeState(), "tools")).toEqual({ count: 0, total: 0 });
  });

  it("buys cheapest first while money lasts, including repeat levels", () => {
    const c0 = upgradeCost(def("context_boost"), 0);
    const c1 = upgradeCost(def("context_boost"), 1);
    const p0 = upgradeCost(def("plus_plan"), 0);
    const twoCheapest = [c0, c1, p0].sort((a, b) => a - b);
    const firstTwo = (twoCheapest[0] ?? 0) + (twoCheapest[1] ?? 0);
    const plan = buyAllPlan(makeState({ dollars: firstTwo }), "tools");
    expect(plan).toEqual({ count: 2, total: firstTwo });
    const firstThree = firstTwo + (twoCheapest[2] ?? 0);
    const richer = buyAllPlan(makeState({ dollars: firstThree }), "tools");
    expect(richer.count).toBeGreaterThanOrEqual(3);
    expect(richer.total).toBeLessThanOrEqual(firstThree);
  });

  it("never spends more than the balance", () => {
    const plan = buyAllPlan(makeState({ dollars: 5000 }), "tools");
    expect(plan.count).toBeGreaterThan(5);
    expect(plan.total).toBeLessThanOrEqual(5000);
  });

  it("unlocks prerequisites bought earlier in the same plan", () => {
    const cost = upgradeCost(def("auto_commit"), 0) + upgradeCost(def("ci_pipeline"), 0);
    const maxed = categoryDefs("tools", 1).filter(
      (d) => d.id !== "auto_commit" && d.id !== "ci_pipeline",
    );
    const state = makeState({
      dollars: cost,
      tools: Object.fromEntries(maxed.map((d) => [d.id, d.maxLevel])),
    });
    expect(buyAllPlan(state, "tools")).toEqual({ count: 2, total: cost });
  });
});
