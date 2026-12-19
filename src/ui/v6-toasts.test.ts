import { describe, expect, it } from "vitest";
import type { DomainEvent } from "../core/events";
import { createInitialState } from "../core/state";
import { dollars, seconds, users } from "../core/units";
import { v6ToastsForEvents } from "./v6-toasts";

const state = createInitialState(1);

describe("v6-toasts", () => {
  it("maps Product Hunt, StickerDropped, first Necromancer, Rewrite, and Autopilot events", () => {
    const events: readonly DomainEvent[] = [
      {
        type: "SurgeEnded",
        surgeId: "s-1",
        kind: "product_hunt",
        usersGained: users(0),
        dollarsGained: dollars(18400),
      },
      { type: "StickerDropped", stickerId: "merged-on-friday" },
      { type: "TestNecromancerBounty", prId: "pr-1", bonusDollars: dollars(400), count: 1 },
      { type: "TestNecromancerBounty", prId: "pr-2", bonusDollars: dollars(400), count: 2 },
      { type: "RewriteCompleted", success: true, stacks: 1, throughputMult: 1.5 },
      {
        type: "AutopilotEnded",
        outcome: "brilliant",
        ticketsShipped: 7,
        dollarsEarned: dollars(41200),
        bugsShipped: 3,
      },
    ];
    const toasts = v6ToastsForEvents(events, state);
    expect(toasts.map((t) => [t.kind, t.iconId ?? t.stickerId])).toEqual([
      ["v6_win", "rocket"],
      ["sticker", "merged-on-friday"],
      ["v6_win", "necromancer"],
      ["v6_win", "rewrite"],
      ["v6_win", "autopilot"],
    ]);
    expect(toasts[0]?.title).toContain("Product Hunt #1");
    expect(toasts[1]?.title).toBe("New sticker · Merged on a Friday");
  });

  it("maps viral and broke agent wanders and suppresses cascade autopilot toasts", () => {
    const events: readonly DomainEvent[] = [
      {
        type: "AgentWandered",
        outcome: "viral",
        featureName: "Dark mode for the 404 page",
        usersGained: users(1200),
        caption: "Shipped it",
      },
      {
        type: "AgentWandered",
        outcome: "broke",
        featureName: "refactored billing",
        usersGained: users(0),
        caption: "Oops",
      },
      {
        type: "AutopilotEnded",
        outcome: "cascade",
        ticketsShipped: 2,
        dollarsEarned: dollars(500),
        bugsShipped: 4,
      },
      { type: "MergeLordActivated", multiplier: 2, durationSec: seconds(45) },
    ];
    const toasts = v6ToastsForEvents(events, state);
    expect(toasts.map((t) => t.kind)).toEqual(["v6_win", "v6_warn", "v6_win"]);
    expect(toasts[0]?.reward).toBe("+1.20K users");
    expect(toasts[2]?.title).toBe("Merge Lord ×2");
  });
});
