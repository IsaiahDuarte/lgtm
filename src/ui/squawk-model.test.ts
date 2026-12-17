import { describe, expect, it } from "vitest";
import { createInitialSquawkState } from "../core/squawk-types";
import type { SquawkBanner } from "../core/squawk-types";
import { seconds } from "../core/units";
import {
  alertKind,
  bannerCountText,
  channelEntries,
  dmChannelId,
  headerMetaText,
  planFeedDiff,
  selectTopBanner,
  splitMentions,
  typingText,
  unreadTotal,
} from "./squawk-model";

function makeBanner(overrides: Partial<SquawkBanner> = {}): SquawkBanner {
  return {
    id: "b-1",
    messageId: "m-1",
    channelId: "general",
    sender: "dana",
    lineId: "game_start_dana",
    count: 1,
    createdAtSec: seconds(5),
    priority: "normal",
    ...overrides,
  };
}

describe("squawk-model", () => {
  it("computes unread totals, mention badges and header meta", () => {
    const base = createInitialSquawkState();
    const squawk = {
      ...base,
      channels: {
        ...base.channels,
        eng: { unreadCount: 5, mentionCount: 0, messages: [] },
        incidents: { unreadCount: 12, mentionCount: 2, messages: [] },
        [dmChannelId("dana")]: { unreadCount: 1, mentionCount: 0, messages: [] },
      },
    };
    expect(unreadTotal(squawk)).toBe(18);
    expect(headerMetaText(18)).toBe("18 unread");
    expect(headerMetaText(0)).toBe("");
    const entries = channelEntries(squawk);
    const incidents = entries.find((e) => e.id === "incidents");
    expect(incidents?.isMention).toBe(true);
    expect(incidents?.badge).toBe("2");
    expect(incidents?.srText).toBe(", 2 mentions");
    expect(entries.some((e) => e.id === "dm:dana")).toBe(true);
  });

  it("splits @you mentions and identifies alert lines", () => {
    const segments = splitMentions("hey @you check this");
    expect(segments).toEqual([
      { text: "hey ", mention: false },
      { text: "@you", mention: true },
      { text: " check this", mention: false },
    ]);
    expect(alertKind("[FIRING] 5xx > 5%")).toBe("firing");
    expect(alertKind("[RESOLVED] after 1m")).toBe("resolved");
    expect(alertKind("plain chat")).toBeNull();
  });

  it("plans append-only feed diffs and rebuilds when history diverges", () => {
    expect(planFeedDiff(["m1", "m2"], ["m1", "m2", "m3"])).toEqual({
      kind: "patch",
      dropHead: 0,
      append: ["m3"],
    });
    expect(planFeedDiff(["m1", "m2", "m3"], ["m2", "m3", "m4"])).toEqual({
      kind: "patch",
      dropHead: 1,
      append: ["m4"],
    });
    expect(planFeedDiff(["m1", "m2"], ["m9"])).toEqual({ kind: "rebuild" });
  });

  it("prioritizes urgent banners with up to 2 peeks and formats typing status", () => {
    const banners = [
      makeBanner({ id: "b-1", priority: "normal" }),
      makeBanner({ id: "b-2", priority: "urgent", count: 47 }),
      makeBanner({ id: "b-3", priority: "urgent", count: 48 }),
    ];
    const picked = selectTopBanner(banners);
    expect(picked.top?.id).toBe("b-3");
    expect(picked.peeks).toBe(2);
    expect(bannerCountText(48)).toBe("+48");
    expect(bannerCountText(1)).toBe("now");

    const roster = createInitialSquawkState().roster;
    expect(typingText(roster)).toBe("");
    expect(typingText({ ...roster, dana: "typing" })).toBe("Dana is typing…");
    expect(typingText({ ...roster, dana: "typing", priya: "typing" })).toBe(
      "Dana and Priya are typing…",
    );
  });
});
