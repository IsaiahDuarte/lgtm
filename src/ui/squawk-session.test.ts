import { describe, expect, it } from "vitest";
import { createInitialSquawkState } from "../core/squawk-types";
import type { SquawkMessage, SquawkState } from "../core/squawk-types";
import { seconds } from "../core/units";
import { buildUnifiedMessages } from "./squawk-model";
import {
  coreUnreadIds,
  hasFreshUnread,
  newCountLabel,
  newMessageCount,
  nextKeptUnread,
  sameIdOrder,
} from "./squawk-session";

function msg(id: string, createdAtSec: number): SquawkMessage {
  return {
    id,
    sender: "dana",
    lineId: "sq-start-dana-1",
    createdAtSec: seconds(createdAtSec),
    reactions: {},
  };
}

function withGeneral(messages: readonly SquawkMessage[], unreadCount: number): SquawkState {
  const base = createInitialSquawkState();
  return {
    ...base,
    channels: { ...base.channels, general: { unreadCount, mentionCount: 0, messages } },
  };
}

describe("Squawk session snapshot", () => {
  const unread = withGeneral([msg("a", 1), msg("b", 2), msg("c", 3)], 2);
  const allRead = withGeneral([msg("a", 1), msg("b", 2), msg("c", 3)], 0);

  it("lists the ids core counts as unread", () => {
    expect(coreUnreadIds(unread)).toEqual(["b", "c"]);
    expect(coreUnreadIds(allRead)).toEqual([]);
  });

  it("keeps opened messages under New after core marks them read, until Squawk closes", () => {
    const latched = nextKeptUnread({
      kept: new Set(),
      squawk: unread,
      wasShown: false,
      isShown: false,
    });
    expect([...latched]).toEqual(["b", "c"]);
    const opened = nextKeptUnread({
      kept: latched,
      squawk: allRead,
      wasShown: false,
      isShown: true,
    });
    expect(opened).toBe(latched);
    const items = buildUnifiedMessages(allRead, opened);
    expect(items.map((item) => item.message.id)).toEqual(["c", "b", "a"]);
    expect(newMessageCount(items)).toBe(2);
    const closed = nextKeptUnread({
      kept: opened,
      squawk: allRead,
      wasShown: true,
      isShown: false,
    });
    expect(closed.size).toBe(0);
  });

  it("labels the New group and detects fresh unread arrivals", () => {
    expect(newCountLabel(0)).toBe("");
    expect(newCountLabel(1)).toBe("1 new message");
    expect(newCountLabel(3)).toBe("3 new messages");
    const items = buildUnifiedMessages(unread);
    expect(hasFreshUnread(["a", "b"], items)).toBe(true);
    expect(hasFreshUnread(["a", "b", "c"], items)).toBe(false);
    expect(sameIdOrder(["c", "b"], ["c", "b"])).toBe(true);
    expect(sameIdOrder(["c", "b"], ["b", "c"])).toBe(false);
  });
});
