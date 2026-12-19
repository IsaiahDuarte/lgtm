import { describe, expect, it } from "vitest";
import type { ActivePrStageSnapshot } from "../core/selectors/stage-selectors";
import { dollars, users } from "../core/units";
import { buildPrCard, ratePreviewText, usersPreviewText } from "./pr-card-model";

const snapshot: ActivePrStageSnapshot = {
  ticketId: "t-03-loading-spinner",
  ticketNumber: 3,
  title: "Add a loading spinner so it feels faster",
  hunksTarget: 5,
  hunksCompleted: 3,
  payoutPreview: dollars(12.4),
  usersPreview: users(4),
  blocks: [
    { hunkId: "a", state: "accepted_unreviewed" },
    { hunkId: "b", state: "reviewed_clean" },
    { hunkId: "c", state: "bug_caught" },
    { hunkId: "slot-3", state: "pending" },
    { hunkId: "slot-4", state: "pending" },
  ],
  conveyor: [],
  focusedPrId: null,
  productFeatures: [],
};

describe("buildPrCard", () => {
  it("shows PR #N, the full title, one block per hunk, done/target and the $/min payout", () => {
    const card = buildPrCard(snapshot);
    expect(card).toMatchObject({
      hasTicket: true,
      badge: "PR #3",
      title: "Add a loading spinner so it feels faster",
      countText: "3/5",
      usersText: "+4 users",
      rateText: "+$12/min",
      isReady: false,
      isDense: false,
    });
    expect(card.blocks).toEqual([
      "accepted_unreviewed",
      "reviewed_clean",
      "bug_caught",
      "pending",
      "pending",
    ]);
    expect(card.ariaLabel).toContain("1 reviewed clean");
  });

  it("switches to slim blocks at 13–16 and a stacked progress bar above 16", () => {
    const denseBlocks = Array.from({ length: 15 }, (_, index) => ({
      hunkId: `d${String(index)}`,
      state: "accepted_unreviewed" as const,
    }));
    const dense = buildPrCard({
      ...snapshot,
      hunksTarget: 15,
      hunksCompleted: 15,
      blocks: denseBlocks,
    });
    expect(dense.isReady).toBe(true);
    expect(dense.isDense).toBe(true);
    expect(dense.isBar).toBe(false);

    const barBlocks = [
      ...Array.from({ length: 20 }, (_, i) => ({
        hunkId: `r${String(i)}`,
        state: "reviewed_clean" as const,
      })),
      ...Array.from({ length: 10 }, (_, i) => ({
        hunkId: `c${String(i)}`,
        state: "bug_caught" as const,
      })),
      ...Array.from({ length: 22 }, (_, i) => ({
        hunkId: `a${String(i)}`,
        state: "accepted_unreviewed" as const,
      })),
      ...Array.from({ length: 10 }, (_, i) => ({
        hunkId: `p${String(i)}`,
        state: "pending" as const,
      })),
    ];
    const barCard = buildPrCard({
      ...snapshot,
      hunksTarget: 62,
      hunksCompleted: 52,
      blocks: barBlocks,
    });
    expect(barCard.isBar).toBe(true);
    expect(barCard.isDense).toBe(false);
    expect(barCard.bar.reviewedPct).toBe("32.26%");
    expect(barCard.bar.caughtPct).toBe("16.13%");
    expect(barCard.bar.acceptedPct).toBe("35.48%");

    const idle = buildPrCard({ ...snapshot, ticketNumber: null, hunksTarget: 0 });
    expect(idle).toMatchObject({
      hasTicket: false,
      title: "All tickets shipped",
      blocks: [],
      isBar: false,
    });
  });

  it("formats users and $/min compactly", () => {
    expect(usersPreviewText(1)).toBe("+1 user");
    expect(usersPreviewText(1530)).toBe("+1.5K users");
    expect(ratePreviewText(750)).toBe("+$750/min");
  });
});
