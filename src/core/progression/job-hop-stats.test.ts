import { describe, expect, it } from "vitest";
import { JOB_HOP_PERKS } from "../content/act23/bosses-endings";
import { completeEnding, enterEndlessMode } from "../events/boss-finale";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { arr, dollars, seconds, users } from "../units";
import { jobHop } from "./job-hop";

function makeProgressedState(): GameState {
  const base = createInitialState(303);
  return {
    ...base,
    clock: { ...base.clock, act: 2, careerLevel: "mid", elapsedSec: seconds(900) },
    product: { users: users(12_000), arr: arr(420_000), dollarsPerSec: dollars(185) },
    prestige: { lifetimeArr: arr(200_000), hops: 0, perks: [] },
    jobHopOffer: {
      fromAct: 2,
      toAct: 3,
      perkChoices: JOB_HOP_PERKS.map((perk) => perk.id),
      offeredAtSec: seconds(900),
    },
    stats: {
      ...base.stats,
      ticketsShipped: 22,
      careerTicketsShipped: 44,
      peakDollarsPerSec: dollars(90),
      bugsCaughtByReview: 11,
      bugsCaughtByCi: 6,
      incidentsSurvived: 4,
    },
  };
}

describe("Job Hop and Endless career stat persistence", () => {
  it("preserves and snapshots lifetimeArr, peakDollarsPerSec, careerTicketsShipped, bugsCaught, and incidentsSurvived across jobHop", () => {
    const res = jobHop(makeProgressedState(), "signing_bonus");
    expect(res.state.product).toEqual({ users: 0, arr: 0, dollarsPerSec: 0 });
    expect(res.state.prestige.lifetimeArr).toBe(420_000);
    expect(res.state.stats.peakDollarsPerSec).toBe(185);
    expect(res.state.stats.ticketsShipped).toBe(0);
    expect(res.state.stats.careerTicketsShipped).toBe(44);
    expect(res.state.stats.bugsCaughtByReview + res.state.stats.bugsCaughtByCi).toBe(17);
    expect(res.state.stats.incidentsSurvived).toBe(4);
  });

  it("preserves and snapshots career stats through ending completion and Endless mode entry", () => {
    const base = makeProgressedState();
    const act3: GameState = {
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior" },
      product: { users: users(92_000), arr: arr(1_200_000), dollarsPerSec: dollars(300) },
    };
    const ended = completeEnding(act3, "ending_review_true");
    const endless = enterEndlessMode(ended.state);
    expect(endless.state.ending?.endlessActive).toBe(true);
    expect(endless.state.prestige.lifetimeArr).toBe(1_200_000);
    expect(endless.state.stats.peakDollarsPerSec).toBe(300);
    expect(endless.state.stats.careerTicketsShipped).toBe(44);
    expect(endless.state.stats.bugsCaughtByReview + endless.state.stats.bugsCaughtByCi).toBe(17);
    expect(endless.state.stats.incidentsSurvived).toBe(4);
  });
});
