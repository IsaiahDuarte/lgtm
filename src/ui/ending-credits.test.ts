import { describe, expect, it } from "vitest";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { arr, users } from "../core/units";
import { creditStats } from "./ending-credits";

describe("creditStats", () => {
  it("omits zeroed rows so ending credits never contradict story copy with 0 tickets/bugs/incidents", () => {
    const base = createInitialState(11);
    const partial: GameState = {
      ...base,
      product: { ...base.product, users: users(92_000), arr: arr(420_000) },
      achievements: ["ten_thousand_files", "true_ending"],
    };
    expect(creditStats(partial)).toEqual([
      { label: "Users", value: "92.0K" },
      { label: "Lifetime ARR", value: "$420K" },
      { label: "Achievements", value: "2" },
    ]);
  });

  it("includes every populated career stat formatted with the shared K..Dc compact formatter", () => {
    const base = createInitialState(12);
    const full: GameState = {
      ...base,
      product: { ...base.product, users: users(125_000), arr: arr(2_400_000) },
      prestige: { ...base.prestige, lifetimeArr: arr(1.23e21) },
      achievements: ["true_ending"],
      stats: {
        ...base.stats,
        careerTicketsShipped: 64,
        bugsCaughtByReview: 12,
        bugsCaughtByCi: 8,
        incidentsSurvived: 5,
      },
    };
    expect(creditStats(full)).toEqual([
      { label: "Tickets shipped", value: "64" },
      { label: "Users", value: "125K" },
      { label: "Lifetime ARR", value: "$1.23Sx" },
      { label: "Bugs caught", value: "20" },
      { label: "Incidents survived", value: "5" },
      { label: "Achievements", value: "1" },
    ]);
  });
});
