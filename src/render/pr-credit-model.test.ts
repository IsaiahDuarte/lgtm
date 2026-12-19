import { describe, expect, it } from "vitest";
import type { ActivePrStageSnapshot } from "../core/selectors/stage-selectors";
import { dollars, users } from "../core/units";
import { MIN_VISIBLE_CREDIT, buildPrCredit, tokensPerSecOf } from "./pr-credit-model";

function snapshot(patch: Partial<ActivePrStageSnapshot> = {}): ActivePrStageSnapshot {
  return {
    ticketId: "t-01",
    ticketNumber: 7,
    title: "Add dark mode to 404",
    hunksTarget: 62,
    hunksTargetRaw: 196,
    creditPerHunk: 3.2,
    hunksCompleted: 18,
    payoutPreview: dollars(40),
    usersPreview: users(40),
    blocks: [],
    conveyor: [],
    focusedPrId: null,
    productFeatures: [],
    ...patch,
  };
}

describe("pr-credit-model", () => {
  it("returns null below MIN_VISIBLE_CREDIT or when no ticket is active", () => {
    expect(buildPrCredit(snapshot({ creditPerHunk: 1 }))).toBeNull();
    expect(buildPrCredit(snapshot({ creditPerHunk: MIN_VISIBLE_CREDIT - 0.01 }))).toBeNull();
    expect(buildPrCredit(snapshot({ ticketNumber: null }))).toBeNull();
  });

  it("formats short, compressed long, and spoken Context Boost labels", () => {
    const model = buildPrCredit(snapshot());
    expect(model).toEqual({
      short: "3.2× big",
      long: "196 → 62 big hunks",
      spoken: "Context Boost: 196 changes compressed to 62 big hunks",
      rate: null,
    });
  });

  it("uses integer multiplier copy when raw equals target and falls back to hunkCredit", () => {
    const uncompressed = buildPrCredit(
      snapshot({ creditPerHunk: 2, hunksTarget: 10, hunksTargetRaw: 10 }),
    );
    expect(uncompressed).toEqual({
      short: "2× big",
      long: "2× credit per hunk",
      spoken: "Context Boost: each hunk counts 2 times",
      rate: null,
    });

    const fallbackSnapshot: ActivePrStageSnapshot = {
      ticketId: "t-01",
      ticketNumber: 7,
      title: "Add dark mode to 404",
      hunksTarget: 10,
      hunksTargetRaw: 20,
      hunkCredit: 2,
      hunksCompleted: 4,
      payoutPreview: dollars(40),
      usersPreview: users(40),
      blocks: [],
      conveyor: [],
      focusedPrId: null,
      productFeatures: [],
    };
    expect(buildPrCredit(fallbackSnapshot)?.short).toBe("2× big");
    expect(tokensPerSecOf(snapshot())).toBeNull();
  });
});
