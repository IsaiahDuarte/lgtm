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

  it("flags ready, switches to slim blocks past 12, and goes calm with no ticket", () => {
    const blocks = Array.from({ length: 20 }, (_, index) => ({
      hunkId: `h${String(index)}`,
      state: "accepted_unreviewed" as const,
    }));
    const full = buildPrCard({ ...snapshot, hunksTarget: 20, hunksCompleted: 20, blocks });
    expect(full.isReady).toBe(true);
    expect(full.isDense).toBe(true);
    const idle = buildPrCard({ ...snapshot, ticketNumber: null, hunksTarget: 0 });
    expect(idle).toMatchObject({ hasTicket: false, title: "All tickets shipped", blocks: [] });
  });

  it("formats users and $/min compactly", () => {
    expect(usersPreviewText(1)).toBe("+1 user");
    expect(usersPreviewText(1530)).toBe("+1.5K users");
    expect(ratePreviewText(750)).toBe("+$750/min");
  });
});
