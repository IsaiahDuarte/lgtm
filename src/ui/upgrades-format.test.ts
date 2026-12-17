import { describe, expect, it } from "vitest";
import { getAct1Upgrade } from "../core/content/upgrades";
import type { UpgradeDef } from "../core/content/schemas";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { dollars } from "../core/units";
import { buildUpgradeRow, upgradeCost } from "./upgrade-model";
import {
  buyAllLabel,
  formatEta,
  formatPrice,
  nextBuyCaption,
  nextBuyLabel,
  priceButtonLabel,
  spokenPrice,
} from "./upgrades-format";

interface Setup {
  readonly dollars?: number;
  readonly dollarsPerSec?: number;
  readonly tools?: Readonly<Record<string, number>>;
}

function makeState(setup: Setup = {}): GameState {
  const base = createInitialState(1);
  return {
    ...base,
    currencies: { ...base.currencies, dollars: dollars(setup.dollars ?? 0) },
    product: { ...base.product, dollarsPerSec: dollars(setup.dollarsPerSec ?? 0) },
    upgrades: { ...base.upgrades, tools: setup.tools ?? {} },
  };
}

function def(id: string): UpgradeDef {
  const found = getAct1Upgrade(id);
  if (!found) throw new Error(`missing upgrade ${id}`);
  return found;
}

describe("upgrade labels", () => {
  it("formats prices per currency", () => {
    expect(formatPrice(9800, "dollars")).toBe("$9.80K");
    expect(formatPrice(120, "xp")).toBe("120 XP");
    expect(formatPrice(18, "lessons")).toBe("18 L");
    expect(spokenPrice(18, "lessons")).toBe("18 lessons");
    expect(spokenPrice(5, "xp")).toBe("5 XP");
  });

  it("formats ETAs", () => {
    expect(formatEta(null)).toBe("");
    expect(formatEta(0)).toBe("");
    expect(formatEta(34)).toBe("in 0:34");
    expect(formatEta(1e9)).toBe("in 99h+");
  });

  it("labels the price button for every state", () => {
    const boostCost = upgradeCost(def("context_boost"), 0);
    const half = boostCost / 2;
    const eta = Math.ceil(boostCost - half);
    const etaStr = `0:${String(eta).padStart(2, "0")}`;
    const saving = buildUpgradeRow(
      makeState({ dollars: half, dollarsPerSec: 1 }),
      def("context_boost"),
    );
    expect(priceButtonLabel(saving)).toBe(
      `Context Boost: $${String(boostCost)}, affordable in ${etaStr}`,
    );
    const noIncome = buildUpgradeRow(makeState({ dollars: half }), def("context_boost"));
    expect(priceButtonLabel(noIncome)).toBe(
      `Context Boost: $${String(boostCost)}, 50 percent saved`,
    );
    const yes = buildUpgradeRow(makeState({ dollars: boostCost }), def("context_boost"));
    expect(priceButtonLabel(yes)).toBe(`Buy Context Boost for $${String(boostCost)}`);
    const locked = buildUpgradeRow(makeState(), def("pro_plan"));
    expect(priceButtonLabel(locked)).toBe("Pro Plan: locked, Needs Plus Plan");
    const maxed = buildUpgradeRow(makeState({ tools: { auto_commit: 1 } }), def("auto_commit"));
    expect(priceButtonLabel(maxed)).toBe("Auto-commit: maxed out");
  });

  it("labels the next buy CTA", () => {
    const autoCost = upgradeCost(def("auto_commit"), 0);
    const yes = buildUpgradeRow(makeState({ dollars: autoCost }), def("auto_commit"));
    expect(nextBuyLabel(yes)).toBe(
      `Next buy: Auto-commit, $${String(autoCost)}. Changes how you play.`,
    );
    expect(nextBuyCaption(yes)).toBe("Next buy · changes play");
    const boostCost = upgradeCost(def("context_boost"), 0);
    const half = boostCost / 2;
    const etaStr = `0:${String(Math.ceil(boostCost - half)).padStart(2, "0")}`;
    const saving = buildUpgradeRow(
      makeState({ dollars: half, dollarsPerSec: 1 }),
      def("context_boost"),
    );
    expect(nextBuyLabel(saving)).toBe(
      `Saving up for Context Boost, $${String(boostCost)}, affordable in ${etaStr}.`,
    );
    expect(nextBuyCaption(saving)).toBe(`Saving up · in ${etaStr}`);
  });

  it("labels buy all", () => {
    expect(buyAllLabel(1, 12, "dollars")).toBe(
      "Buy all: buys cheapest first while money lasts, 1 item for $12",
    );
    expect(buyAllLabel(3, 7, "lessons")).toContain("3 items for 7 lessons");
  });
});
