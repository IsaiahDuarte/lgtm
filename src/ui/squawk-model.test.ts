import { describe, expect, it } from "vitest";
import { createInitialSquawkState } from "../core/squawk-types";
import type { SquawkMessage } from "../core/squawk-types";
import { seconds } from "../core/units";
import {
  alertKind,
  buildUnifiedMessages,
  clampActiveChannel,
  dmChannelId,
  originPillLabel,
  originPillTone,
  pendingDecisionCount,
  planFeedDiff,
  splitMentions,
  typingText,
  unreadTotal,
} from "./squawk-model";

function makeMsg(
  id: string,
  sender: SquawkMessage["sender"],
  createdAtSec: number,
  lineId = "sq-start-dana-1",
): SquawkMessage {
  return { id, sender, lineId, createdAtSec: seconds(createdAtSec), reactions: {} };
}

describe("squawk-model", () => {
  it("merges channels chronologically with origin pills and unread flags", () => {
    const base = createInitialSquawkState();
    const squawk = {
      ...base,
      channels: {
        ...base.channels,
        general: {
          unreadCount: 0,
          mentionCount: 0,
          messages: [makeMsg("msg-1", "dana", 5)],
        },
        deploys: {
          unreadCount: 1,
          mentionCount: 0,
          messages: [makeMsg("msg-2", "deploy-bot", 12), makeMsg("msg-4", "deploy-bot", 25)],
        },
        [dmChannelId("priya")]: {
          unreadCount: 1,
          mentionCount: 0,
          messages: [makeMsg("msg-3", "priya", 18, "sq-dm-review-request")],
        },
      },
    };

    expect(unreadTotal(squawk)).toBe(2);
    const all = buildUnifiedMessages(squawk, "all");
    expect(all.map((item) => item.message.id)).toEqual(["msg-1", "msg-2", "msg-3", "msg-4"]);
    expect(all.map((item) => item.originLabel)).toEqual([
      "#general",
      "#deploys",
      "DM · Priya",
      "#deploys",
    ]);
    expect(all.map((item) => item.isUnread)).toEqual([false, false, true, true]);

    const unreadOnly = buildUnifiedMessages(squawk, "unread");
    expect(unreadOnly.map((item) => item.message.id)).toEqual(["msg-3", "msg-4"]);
  });

  it("formats origin pills and tones for channels and DMs", () => {
    expect(originPillLabel("deploys")).toBe("#deploys");
    expect(originPillLabel("incidents")).toBe("#incidents");
    expect(originPillLabel(dmChannelId("priya"))).toBe("DM · Priya");
    expect(originPillLabel(dmChannelId("quill"))).toBe("DM · Quill");
    expect(originPillTone("deploys")).toBe("deploys");
    expect(originPillTone("incidents")).toBe("incidents");
    expect(originPillTone(dmChannelId("dana"))).toBe("dm");
    expect(originPillTone("general")).toBe("default");
  });

  it("counts pending DM decisions cleanly", () => {
    const base = createInitialSquawkState();
    expect(pendingDecisionCount(base)).toBe(0);
    const withDecision = {
      ...base,
      pendingDmDecision: {
        id: "dec-1",
        kind: "review_request" as const,
        sender: "priya" as const,
        lineId: "sq-dm-review-request",
        acceptLabel: "Review",
        declineLabel: "Pass",
        createdAtSec: seconds(30),
      },
    };
    expect(pendingDecisionCount(withDecision)).toBe(1);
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
