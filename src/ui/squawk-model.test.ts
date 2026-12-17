import { describe, expect, it } from "vitest";
import { createInitialSquawkState } from "../core/squawk-types";
import {
  alertKind,
  channelEntries,
  clampActiveChannel,
  dmChannelId,
  planFeedDiff,
  splitMentions,
  typingText,
  unreadTotal,
  visibleChannelEntries,
} from "./squawk-model";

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
    const visible = visibleChannelEntries(squawk, "general").map((entry) => entry.id);
    expect(visible).toEqual(["general", "eng", "incidents", dmChannelId("dana")]);
    expect(visibleChannelEntries(squawk, "random").map((entry) => entry.id)).toContain("random");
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

  it("clamps a missing DM channel back to general after a slot reset", () => {
    const base = createInitialSquawkState();
    expect(clampActiveChannel(base, dmChannelId("priya"))).toBe("general");
    expect(clampActiveChannel(base, "incidents")).toBe("incidents");
    const withDm = {
      ...base,
      channels: {
        ...base.channels,
        [dmChannelId("priya")]: { unreadCount: 0, mentionCount: 0, messages: [] },
      },
    };
    expect(clampActiveChannel(withDm, dmChannelId("priya"))).toBe(dmChannelId("priya"));
  });

  it("formats typing status", () => {
    const roster = createInitialSquawkState().roster;
    expect(typingText(roster)).toBe("");
    expect(typingText({ ...roster, dana: "typing" })).toBe("Dana is typing…");
    expect(typingText({ ...roster, dana: "typing", priya: "typing" })).toBe(
      "Dana and Priya are typing…",
    );
  });
});
