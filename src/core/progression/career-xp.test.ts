import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { getStoryTicketsForAct } from "../content/catalog";
import { CORE_TUNING } from "../content/events";
import { parseSave, serializeSave } from "../save/save-codec";
import { effectiveCareerXp } from "../selectors/selectors";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { ratio, seconds, xp } from "../units";
import { canPromoteToAct2 } from "./acts";

const V2_FIXTURE_PATH = resolve(import.meta.dirname, "../save/fixtures/v2-save.json");

describe("Career XP tracking (lifetimeXp + effectiveCareerXp)", () => {
  it("tracks lifetimeXp across XP awards and never drops promotion progress when buying Skills upgrades", () => {
    const initial = createInitialState(77);
    const act1Ids = getStoryTicketsForAct(1).map((t) => t.id);
    const preReview: GameState = {
      ...initial,
      currencies: {
        ...initial.currencies,
        xp: xp(CORE_TUNING.economy.act1PromotionXpRequired - 1),
      },
      stats: {
        ...initial.stats,
        lifetimeXp: xp(CORE_TUNING.economy.act1PromotionXpRequired - 1),
      },
      sprint: { ...initial.sprint, shippedTicketIds: act1Ids.slice(0, 19) },
      editor: {
        ...initial.editor,
        hunks: [
          {
            id: "h-xp-gain",
            laneIndex: 0,
            ticketId: act1Ids[19] ?? "t-20-q4-demo-polish",
            templateId: "ht-1",
            filePath: "src/app.ts",
            lines: [{ lineNumber: 1, kind: "add", text: "export const ok = true;" }],
            status: "reviewing",
            streamProgress: ratio(1),
            bug: null,
            reviewedByPlayer: false,
            createdAtSec: seconds(50),
          },
        ],
      },
    };

    const earned = step(preReview, { type: "ReviewMarkClean", hunkId: "h-xp-gain" });
    expect(earned.state.stats.lifetimeXp).toBeGreaterThan(preReview.stats.lifetimeXp);
    expect(effectiveCareerXp(earned.state)).toBe(earned.state.stats.lifetimeXp);
    expect(effectiveCareerXp(earned.state)).toBeGreaterThanOrEqual(
      CORE_TUNING.economy.act1PromotionXpRequired,
    );

    const readyToPromote: GameState = {
      ...earned.state,
      sprint: { ...earned.state.sprint, shippedTicketIds: act1Ids },
    };
    expect(canPromoteToAct2(readyToPromote)).toBe(true);

    const xpBeforeBuy = readyToPromote.currencies.xp;
    const lifetimeBeforeBuy = readyToPromote.stats.lifetimeXp;
    const bought = step(readyToPromote, {
      type: "BuyUpgrade",
      category: "skills",
      upgradeId: "review_speed",
    });

    expect(bought.state.currencies.xp).toBeLessThan(xpBeforeBuy);
    expect(bought.state.stats.lifetimeXp).toBe(lifetimeBeforeBuy);
    expect(effectiveCareerXp(bought.state)).toBe(lifetimeBeforeBuy);
    expect(canPromoteToAct2(bought.state)).toBe(true);

    const promoted = step(bought.state, { type: "AdvanceToAct2" });
    expect(promoted.state.clock.act).toBe(2);
    expect(promoted.state.stats.lifetimeXp).toBe(lifetimeBeforeBuy);
  });

  it("backfills lifetimeXp from currencies.xp for legacy saves and preserves higher lifetimeXp on round-trip", () => {
    const parsed = parseSave(readFileSync(V2_FIXTURE_PATH, "utf8"));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value.state.stats.lifetimeXp).toBe(parsed.value.state.currencies.xp);
    expect(effectiveCareerXp(parsed.value.state)).toBe(parsed.value.state.currencies.xp);

    const spentState: GameState = {
      ...parsed.value.state,
      currencies: { ...parsed.value.state.currencies, xp: xp(40) },
      stats: { ...parsed.value.state.stats, lifetimeXp: xp(500) },
    };
    const roundTripped = parseSave(serializeSave(spentState, parsed.value.savedAt));
    expect(roundTripped.ok).toBe(true);
    if (!roundTripped.ok) return;
    expect(roundTripped.value.state.currencies.xp).toBe(40);
    expect(roundTripped.value.state.stats.lifetimeXp).toBe(500);
    expect(effectiveCareerXp(roundTripped.value.state)).toBe(500);
  });

  it("keeps lifetimeXp intact across JobHop prestige resets", () => {
    const base = createInitialState(88);
    const readyForHop: GameState = {
      ...base,
      clock: { ...base.clock, act: 2, careerLevel: "mid" },
      currencies: { ...base.currencies, xp: xp(120) },
      stats: { ...base.stats, lifetimeXp: xp(640) },
      jobHopOffer: {
        fromAct: 2,
        toAct: 3,
        perkChoices: ["signing_bonus"],
        offeredAtSec: seconds(500),
      },
    };
    const hopped = step(readyForHop, { type: "JobHop", perkId: "signing_bonus" });
    expect(hopped.state.stats.lifetimeXp).toBe(640);
    expect(effectiveCareerXp(hopped.state)).toBe(640);
  });
});
