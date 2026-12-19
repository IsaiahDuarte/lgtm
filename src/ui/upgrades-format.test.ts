import { describe, expect, it } from "vitest";
import { getUpgradeDef } from "../core/content/catalog";
import { getAct1Upgrade } from "../core/content/upgrades";
import type { UpgradeDef } from "../core/content/schemas";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { dollars } from "../core/units";
import { formatModelName } from "./labels";
import { buildUpgradeRow, upgradeCost } from "./upgrade-model";
import {
  buyAllLabel,
  CATEGORY_EXPLAINERS,
  formatEta,
  formatEtaShort,
  formatPrice,
  buyAllText,
  CURRENCY_GLYPHS,
  levelBadge,
  nextBuyLabel,
  nextLevelTag,
  plainLockReason,
  spokenPrice,
  upgradeCardLabel,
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
    expect(formatPrice(18, "lessons")).toBe("18 Lessons");
    expect(formatPrice(1, "lessons")).toBe("1 Lesson");
    expect(spokenPrice(18, "lessons")).toBe("18 Lessons");
    expect(spokenPrice(5, "xp")).toBe("5 XP");
  });

  it("formats ETAs", () => {
    expect(formatEta(null)).toBe("");
    expect(formatEta(0)).toBe("");
    expect(formatEta(34)).toBe("in 0:34");
    expect(formatEta(1e9)).toBe("in 99h+");
    expect(formatEtaShort(34)).toBe("0:34");
    expect(formatEtaShort(1e9)).toBe("99h+");
    expect(formatEtaShort(null)).toBe("");
  });

  it("labels the whole upgrade card for every state (name, price, then the effect)", () => {
    const boostCost = upgradeCost(def("context_boost"), 0);
    const half = boostCost / 2;
    const eta = Math.ceil(boostCost - half);
    const etaStr = `0:${String(eta).padStart(2, "0")}`;
    const saving = buildUpgradeRow(
      makeState({ dollars: half, dollarsPerSec: 1 }),
      def("context_boost"),
    );
    expect(upgradeCardLabel(saving)).toBe(
      `Context Boost: $${String(boostCost)}, affordable in ${etaStr}. ${saving.effectText}`,
    );
    const noIncome = buildUpgradeRow(makeState({ dollars: half }), def("context_boost"));
    expect(upgradeCardLabel(noIncome)).toBe(
      `Context Boost: $${String(boostCost)}, 50 percent saved. ${noIncome.effectText}`,
    );
    const yes = buildUpgradeRow(makeState({ dollars: boostCost }), def("context_boost"));
    expect(upgradeCardLabel(yes)).toBe(
      `Buy Context Boost for $${String(boostCost)}. ${yes.effectText}. Hold to keep buying`,
    );
    const locked = buildUpgradeRow(makeState(), def("pro_plan"));
    expect(upgradeCardLabel(locked)).toMatch(/^Pro Plan: locked, Buy Plus Plan first/);
    const maxed = buildUpgradeRow(makeState({ tools: { auto_commit: 1 } }), def("auto_commit"));
    expect(upgradeCardLabel(maxed)).toMatch(/^Auto-commit: owned, max level/);
  });

  it("writes plain lock lines, level badges, Buy all text and quick-buy level tags", () => {
    expect(plainLockReason("Act 2")).toBe("Needs Act 2");
    expect(plainLockReason("Mid level")).toBe("Needs Mid level");
    expect(plainLockReason("Needs Plus Plan")).toBe("Buy Plus Plan first");
    expect(plainLockReason("")).toBe("Locked");
    const boost = buildUpgradeRow(makeState({ tools: { context_boost: 1 } }), def("context_boost"));
    expect(levelBadge(boost)).toBe(`1/${String(def("context_boost").maxLevel)}`);
    expect(nextLevelTag(boost)).toBe("Lv 2");
    const auto = buildUpgradeRow(makeState(), def("auto_commit"));
    expect(levelBadge(auto)).toBe("");
    expect(nextLevelTag(auto)).toBe("New");
    const owned = buildUpgradeRow(makeState({ tools: { auto_commit: 1 } }), def("auto_commit"));
    expect(levelBadge(owned)).toBe("MAX");
    expect(buyAllText(0)).toBe("Buy max");
    expect(buyAllText(3)).toBe("Buy max (+3)");
    expect(CURRENCY_GLYPHS).toEqual({ dollars: "$", xp: "XP", lessons: "L" });
  });

  it("labels the Next Upgrade quick-buy", () => {
    const autoCost = upgradeCost(def("auto_commit"), 0);
    const yes = buildUpgradeRow(makeState({ dollars: autoCost }), def("auto_commit"));
    expect(nextBuyLabel(yes)).toBe(
      `Next upgrade: Auto-commit, $${String(autoCost)}. Tap to buy, hold to keep buying. Changes how you play.`,
    );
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
  });

  it("explains each currency tab in one plain line", () => {
    expect(CATEGORY_EXPLAINERS).toEqual({
      tools: "Spend $ on faster AI, bigger token cap & auto\u2011shipping",
      skills: "Earned by reviewing & shipping · boosts review & speed",
      practices: "Earned from incidents · blocks bugs automatically",
    });
  });

  it("labels buy max", () => {
    expect(buyAllLabel(0, 0, "dollars")).toBe("Buy max: nothing affordable right now");
    expect(buyAllLabel(1, 12, "dollars")).toBe(
      "Buy max: buys cheapest first while funds last, 1 item for $12",
    );
    expect(buyAllLabel(3, 7, "lessons")).toContain("3 items for 7 Lessons");
  });

  it("formats V7 model shop rows with brand names, live Speed & Weight, and no fuel glyph", () => {
    expect(formatModelName("tab-complete")).toBe("Tab-complete");
    expect(formatModelName("quill-chat")).toBe("Teraflop Toaster");
    expect(formatModelName("quill-agent")).toBe("Teraflop Workstation");
    expect(formatModelName("quill-3-reasoning")).toBe("Teraflop Mainframe");
    expect(formatModelName("quill-2-turbo")).toBe("Teraflop Mainframe");
    expect(formatModelName("quill-swarm")).toBe("Teraflop Megacluster");
    expect(formatModelName("custom-beta")).toBe("Custom Beta");

    const agentDef = getUpgradeDef("quill_agent");
    expect(agentDef).toBeDefined();
    if (!agentDef) return;
    const base = makeState({ dollars: 20_000, tools: { quill_chat: 1 } });
    const act2: GameState = {
      ...base,
      clock: { ...base.clock, act: 2, careerLevel: "mid" },
      model: { ...base.model, availableModelIds: [...base.model.availableModelIds, "quill-agent"] },
    };
    const row = buildUpgradeRow(act2, agentDef);
    expect(row.name).toBe("Teraflop Workstation");
    expect(row.tierMeta).toMatchObject({
      role: "workhorse",
      speedText: "123 tok/s",
      weightText: "×2",
    });
    expect(row.effectText).toBe("Speed 123 tok/s · ×2");
    expect(row.effectText).not.toContain("◆");
    expect(upgradeCardLabel(row)).toContain("Speed 123 tok/s · ×2");

    const swarmDef = getUpgradeDef("quill_swarm");
    expect(swarmDef).toBeDefined();
    if (!swarmDef) return;
    const swarmRow = buildUpgradeRow(act2, swarmDef);
    expect(swarmRow.tierMeta?.weightText).toBe("×6 · 2 lanes");
  });
});
