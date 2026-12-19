import { describe, expect, it } from "vitest";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { dollars, seconds } from "../units";
import {
  ensureEndlessOkrStarted,
  offerPostmortemDraft,
  pickPostmortemPerk,
  recordEndlessOkrShip,
  switchSquad,
  tickEndlessOkr,
} from "./endless-org";

function makeEndlessState(seed = 501): GameState {
  const base = createInitialState(seed);
  return {
    ...base,
    clock: { ...base.clock, act: 3, careerLevel: "senior", elapsedSec: seconds(1200) },
    product: { ...base.product, dollarsPerSec: dollars(200) },
    ending: {
      chosenEndingId: "ending_review_true",
      unlockedEndingIds: ["ending_review_true"],
      endlessUnlocked: true,
      endlessActive: true,
      reachedAtSec: seconds(1100),
    },
  };
}

describe("V9 Endless Org: Quarterly OKRs, Postmortem 1-of-3 Draft, and Multi-Squads", () => {
  it("starts and completes Quarterly OKRs with streak payouts and rolls next quarter", () => {
    const base = makeEndlessState(501);
    const started = ensureEndlessOkrStarted(base);
    expect(started.state.v9.endless.okr).not.toBeNull();
    expect(started.events.some((e) => e.type === "QuarterlyOkrStarted")).toBe(true);

    const okr = started.state.v9.endless.okr;
    if (okr === null) return;
    let curr = started.state;
    for (let i = 0; i < okr.target; i += 1) {
      curr = recordEndlessOkrShip(curr, 0).state;
    }
    const ticked = tickEndlessOkr(curr, seconds(okr.durationSec + 1));
    const finalState = curr.v9.endless.okr?.quarterIndex !== okr.quarterIndex ? curr : ticked.state;
    expect(finalState.v9.endless.okr?.quarterIndex).toBe(2);
    expect(finalState.v9.endless.okr?.completedQuarters).toBe(1);
    expect(finalState.v9.endless.okr?.streak).toBe(1);
    expect(finalState.currencies.dollars).toBeGreaterThan(base.currencies.dollars);
  });

  it("offers 1-of-3 Postmortem draft after Endless incident and applies picked perk", () => {
    const base = makeEndlessState(502);
    const offered = offerPostmortemDraft(base, "inc-1");
    expect(offered.state.v9.endless.postmortemDraft?.options).toHaveLength(3);
    expect(offered.events.some((e) => e.type === "PostmortemDraftOffered")).toBe(true);

    const firstPerk = offered.state.v9.endless.postmortemDraft?.options[0] ?? "";
    expect(pickPostmortemPerk(offered.state, "invalid_perk").events[0]?.type).toBe(
      "CommandRejected",
    );

    const picked = pickPostmortemPerk(offered.state, firstPerk);
    expect(picked.state.v9.endless.postmortemDraft).toBeNull();
    expect(picked.state.v9.endless.pickedPostmortemPerks).toContain(firstPerk);
    expect(picked.events).toEqual([{ type: "PostmortemPerkPicked", perkId: firstPerk }]);
  });

  it("switches between Multi-Squad configs while preserving per-squad routing & seats", () => {
    const base: GameState = {
      ...makeEndlessState(503),
      upgrades: { ...makeEndlessState(503).upgrades, tools: { squad_unlock: 1 } },
    };
    const alphaRouted: GameState = {
      ...base,
      v9: {
        ...base.v9,
        org: { ...base.v9.org, routing: { ...base.v9.org.routing, risky: "ship_it" } },
      },
    };
    const toBeta = switchSquad(alphaRouted, 1);
    expect(toBeta.state.v9.endless.activeSquadIndex).toBe(1);
    expect(toBeta.state.v9.org.routing.risky).toBe("gatekeeper");
    expect(toBeta.events).toEqual([
      { type: "SquadSwitched", activeSquadIndex: 1, squadId: "squad-2" },
    ]);

    const backToAlpha = switchSquad(toBeta.state, 0);
    expect(backToAlpha.state.v9.endless.activeSquadIndex).toBe(0);
    expect(backToAlpha.state.v9.org.routing.risky).toBe("ship_it");
  });
});
