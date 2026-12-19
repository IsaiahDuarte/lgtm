import { describe, expect, it } from "vitest";
import type { DomainEvent } from "../core/events";
import { dollars, tokens, xp } from "../core/units";
import { MAX_LIVE_POPS, autopilotCashFromEvents, coalescePopSpecs } from "./dock-pops";

function accept(hunkId: string, bounty: number, spent = 0): DomainEvent {
  return {
    type: "HunkAccepted",
    hunkId,
    viaLgtm: true,
    hadBug: false,
    bountyDollars: dollars(bounty),
    ...(spent > 0 ? { tokensSpent: tokens(spent) } : {}),
  };
}

describe("dock-pops coalescing & caps", () => {
  it("coalesces multiple same-tick dollar accepts into a single summed cash pop", () => {
    const specs = coalescePopSpecs([accept("h1", 17), accept("h2", 17), accept("h3", 17)]);
    expect(specs).toEqual([{ text: "+$51", tone: "cash" }]);
  });

  it("caps same-tick pops at MAX_LIVE_POPS (2) ordered by priority", () => {
    const events: readonly DomainEvent[] = [
      accept("h1", 25, 2),
      {
        type: "BugCaught",
        hunkId: "h2",
        bugType: "off_by_one",
        source: "review",
        xpEarned: xp(15),
      },
      {
        type: "ShipJackpot",
        ticketId: "t-1",
        prId: "pr-1",
        multiplier: 5,
        bonusDollars: dollars(500),
      },
    ];
    const specs = coalescePopSpecs(events);
    expect(specs).toHaveLength(MAX_LIVE_POPS);
    expect(specs[0]?.tone).toBe("jackpot");
    expect(specs[1]?.tone).toBe("cash");
  });

  it("sums non-crit autopilot dollar events cleanly", () => {
    const events: readonly DomainEvent[] = [
      accept("h1", 17),
      accept("h2", 33),
      {
        type: "HunkCritted",
        hunkId: "h2",
        bonusDollars: dollars(330),
        creditGranted: 10,
        comboCount: 3,
      },
    ];
    expect(autopilotCashFromEvents(events)).toBe(17);
  });
});
