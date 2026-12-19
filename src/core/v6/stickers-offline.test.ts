import { describe, expect, it } from "vitest";
import { V6_STICKERS } from "../content/v6/stickers";
import { applyOfflineCatchup } from "../events/offline";
import { stickerBonus } from "../formulas-v6";
import { jobHop } from "../progression/job-hop";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { dollars, seconds, users } from "../units";
import { evaluateStickerDrops, grantSticker } from "./stickers";

const EXPECTED_STICKER_ICON_IDS = [
  "stk-friday",
  "stk-10k-pr",
  "stk-rm-rf",
  "stk-wfm",
  "stk-10x",
  "stk-necro",
  "stk-oneshot",
  "stk-merge-lord",
  "stk-rust",
  "stk-front-page",
  "stk-combo",
  "stk-jackpot",
  "stk-thinking",
  "stk-blind",
  "stk-autopilot",
  "stk-apology",
] as const;

describe("P1-6 Collectible Laptop Stickers & P1-7 Offline Agent Shipping", () => {
  it("defines all 16 stickers with unique IDs matching STICKER_ICON_IDS 1-for-1", () => {
    expect(V6_STICKERS).toHaveLength(16);
    const ids = new Set(V6_STICKERS.map((s) => s.id));
    expect(ids.size).toBe(16);
    const iconIds = V6_STICKERS.map((s) => s.iconId);
    expect(new Set(iconIds)).toEqual(new Set(EXPECTED_STICKER_ICON_IDS));
  });

  it("drops stickers deterministically once, sums passive bonuses, clears unseen, and survives Job Hop", () => {
    const base = createInitialState(21);
    const withCrits: GameState = {
      ...base,
      stats: { ...base.stats, fridayDeploysShipped: 1, rmRfSurvived: 1 },
      v6: {
        ...base.v6,
        stats: { ...base.v6.stats, crits: 10, oneShots: 1, bestJackpot: 10 },
      },
    };
    const dropped = evaluateStickerDrops(base, withCrits, []);
    expect(dropped.state.v6.stickers.owned).toContain("merged-on-friday");
    expect(dropped.state.v6.stickers.owned).toContain("survived-rm-rf");
    expect(dropped.state.v6.stickers.owned).toContain("ten-x-engineer");
    expect(dropped.state.v6.stickers.owned).toContain("one-shotted");
    expect(dropped.state.v6.stickers.owned).toContain("jackpot-ten");
    expect(dropped.state.v6.stickers.unseen.length).toBe(dropped.state.v6.stickers.owned.length);
    expect(stickerBonus(dropped.state, "cashPct")).toBeCloseTo(0.05, 4);
    expect(stickerBonus(dropped.state, "critPp")).toBeCloseTo(0.01, 4);

    // Re-evaluating does not duplicate owned stickers.
    const again = evaluateStickerDrops(base, dropped.state, []);
    expect(again.events).toHaveLength(0);

    // MarkStickersSeen clears unseen while preserving owned.
    const seen = step(dropped.state, { type: "MarkStickersSeen" });
    expect(seen.state.v6.stickers.unseen).toHaveLength(0);
    expect(seen.state.v6.stickers.owned.length).toBeGreaterThanOrEqual(5);

    // Job Hop preserves owned stickers.
    const withOffer: GameState = {
      ...seen.state,
      clock: { ...seen.state.clock, act: 2, careerLevel: "mid" },
      jobHopOffer: {
        fromAct: 2,
        toAct: 3,
        offeredAtSec: seconds(600),
        perkChoices: ["signing_bonus"],
      },
    };
    const hopped = jobHop(withOffer, "signing_bonus");
    expect(hopped.state.v6.stickers.owned).toEqual(seen.state.v6.stickers.owned);

    // grantSticker is idempotent.
    const dup = grantSticker(hopped.state, "ten-x-engineer");
    expect(dup.events).toHaveLength(0);
  });

  it("gates offline agent report to Act 2+ agent automation and grants apology sticker", () => {
    const base = createInitialState(88);
    // Act 1 with Auto-Merge + Tab-Complete must NOT produce an agent report.
    const act1AutoMerge: GameState = {
      ...base,
      clock: { ...base.clock, act: 1, careerLevel: "junior" },
      model: { ...base.model, activeModelId: "tab-complete" },
      upgrades: { ...base.upgrades, tools: { auto_merge: 1, auto_deploy: 1 } },
    };
    expect(applyOfflineCatchup(act1AutoMerge, seconds(3600)).summary.agent).toBeUndefined();

    // Act 2 without auto_deploy or without an auto-prompting model also returns no agent report.
    const act2ManualModel: GameState = {
      ...act1AutoMerge,
      clock: { ...base.clock, act: 2, careerLevel: "mid" },
      model: { ...base.model, activeModelId: "quill-chat" },
    };
    expect(applyOfflineCatchup(act2ManualModel, seconds(3600)).summary.agent).toBeUndefined();

    // With Act 2 + auto_merge + auto_deploy + quill-agent, produces rich agent report.
    const automated: GameState = {
      ...base,
      clock: { ...base.clock, act: 2, careerLevel: "mid", elapsedSec: seconds(500) },
      model: { ...base.model, activeModelId: "quill-agent" },
      product: { ...base.product, users: users(800), dollarsPerSec: dollars(30) },
      prod: {
        ...base.prod,
        latentBugs: [
          {
            id: "b1",
            bugType: "stub",
            severity: "major",
            ticketId: "t-1",
            introducedAtSec: seconds(100),
          },
          {
            id: "b2",
            bugType: "stub",
            severity: "major",
            ticketId: "t-2",
            introducedAtSec: seconds(110),
          },
        ],
      },
      upgrades: {
        ...base.upgrades,
        tools: { auto_merge: 1, auto_deploy: 1 },
        practices: { oncall_bot: 1 },
      },
    };

    const caught = applyOfflineCatchup(automated, seconds(7200));
    expect(caught.summary.agent).toBeDefined();
    const agent = caught.summary.agent;
    if (agent === undefined || agent === null) return;
    expect(agent.agentName).toBe("Teraflop Workstation");
    expect(agent.ticketsShipped).toBeGreaterThan(0);
    expect(agent.cashEarned).toBeGreaterThan(0);
    expect(agent.headline).toContain("Teraflop Workstation shipped");
    expect(agent.apologies).toBeGreaterThanOrEqual(14);
    expect(caught.state.v6.stickers.owned).toContain("apology-tour");
    expect(caught.state.currencies.dollars).toBeGreaterThan(caught.summary.dollarsEarned);
  });
});
