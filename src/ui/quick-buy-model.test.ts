import { describe, expect, it } from "vitest";
import { getAct1Upgrade } from "../core/content/upgrades";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { dollars, lessons } from "../core/units";
import { buildQuickBuy } from "./quick-buy-model";
import { categoryDefs, upgradeCost } from "./upgrade-model";

interface Setup {
  readonly dollars?: number;
  readonly dollarsPerSec?: number;
  readonly lessons?: number;
  readonly tools?: Readonly<Record<string, number>>;
}

function makeState(setup: Setup = {}): GameState {
  const base = createInitialState(1);
  return {
    ...base,
    currencies: {
      ...base.currencies,
      dollars: dollars(setup.dollars ?? 0),
      lessons: lessons(setup.lessons ?? 0),
    },
    product: { ...base.product, dollarsPerSec: dollars(setup.dollarsPerSec ?? 0) },
    upgrades: { ...base.upgrades, tools: setup.tools ?? {}, practices: {} },
  };
}

function cost(id: string, level = 0): number {
  const def = getAct1Upgrade(id);
  if (!def) throw new Error(`missing upgrade ${id}`);
  return upgradeCost(def, level);
}

describe("Next Upgrade quick-buy", () => {
  it("lights up with a Buy cue when the cheapest upgrade is affordable", () => {
    const price = cost("context_boost");
    const model = buildQuickBuy(makeState({ dollars: price }));
    expect(model).toMatchObject({
      target: { category: "tools", upgradeId: "context_boost" },
      name: "Context Boost",
      glyph: "$",
      level: "New",
      price: `$${String(price)}`,
      cue: "Buy",
      affordable: true,
      progress: 1,
    });
    expect(model.ariaLabel).toMatch(/^Next upgrade: Context Boost, .*Tap to buy, hold to keep/);
    expect(model.iconId).toMatch(/^upg-/);
    expect(model.effect).not.toBe("");
  });

  it("shows the next level tag once owned", () => {
    const price = cost("context_boost", 1);
    const model = buildQuickBuy(makeState({ dollars: price, tools: { context_boost: 1 } }));
    expect(model.name).toBe("Context Boost");
    expect(model.level).toBe("Lv 2");
  });

  it("shows saving-up progress and a bare ETA (no cue without income)", () => {
    const price = cost("context_boost");
    const half = price / 2;
    const withIncome = buildQuickBuy(makeState({ dollars: half, dollarsPerSec: 1 }));
    expect(withIncome.affordable).toBe(false);
    expect(withIncome.progress).toBeCloseTo(0.5);
    expect(withIncome.cue).toMatch(/^\d+:\d{2}$/);
    expect(withIncome.ariaLabel).toMatch(/^Saving up for Context Boost/);
    expect(buildQuickBuy(makeState({ dollars: half })).cue).toBe("");
  });

  it("only offers revealed categories (hidden Practices never win)", () => {
    const hidden = buildQuickBuy(makeState());
    expect(hidden.target?.category).toBe("tools");
    const revealed = buildQuickBuy(makeState({ lessons: 500 }));
    expect(revealed.target?.category).toBe("practices");
    expect(revealed.affordable).toBe(true);
    expect(revealed.glyph).toBe("L");
  });

  it("says all upgrades are bought when nothing is left", () => {
    const tools = Object.fromEntries(categoryDefs("tools").map((d) => [d.id, d.maxLevel]));
    const model = buildQuickBuy(makeState({ tools }));
    expect(model.target).toBeNull();
    expect(model.name).toBe("All upgrades bought");
    expect(model.affordable).toBe(false);
    expect(model.cue).toBe("");
  });
});
