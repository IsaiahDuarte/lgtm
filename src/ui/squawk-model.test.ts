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
  it("merges channels unread-first (newest on top), then read newest-first", () => {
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
    const all = buildUnifiedMessages(squawk);
    expect(all.map((item) => item.message.id)).toEqual(["msg-4", "msg-3", "msg-2", "msg-1"]);
    expect(all.map((item) => item.originLabel)).toEqual([
      "#deploys",
      "DM · Priya",
      "#deploys",
      "#general",
    ]);
    expect(all.map((item) => item.isUnread)).toEqual([true, true, false, false]);

    const kept = buildUnifiedMessages(squawk, new Set(["msg-1"]));
    expect(kept.map((item) => item.message.id)).toEqual(["msg-4", "msg-3", "msg-1", "msg-2"]);
    expect(kept.map((item) => item.isUnread)).toEqual([true, true, true, false]);
  });

  it("formats origin pills and tones for channels and DMs", () => {
    expect(originPillLabel("deploys")).toBe("#deploys");
    expect(originPillLabel("incidents")).toBe("#incidents");
    expect(originPillLabel(dmChannelId("priya"))).toBe("DM · Priya");
    expect(originPillLabel(dmChannelId("quill"))).toBe("DM · Teraflop");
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
