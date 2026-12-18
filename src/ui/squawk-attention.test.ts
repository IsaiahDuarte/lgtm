import { describe, expect, it } from "vitest";
import { createInitialState } from "../core/state";
import type { SquawkChannelState, SquawkState } from "../core/squawk-types";
import { seconds } from "../core/units";
import { attentionCount, hasAmbientUnread } from "./squawk-attention";

const base = createInitialState(7).squawk;

function channel(unreadCount: number, mentionCount = 0): SquawkChannelState {
  return { unreadCount, mentionCount, messages: [] };
}

function withChannels(patch: SquawkState["channels"]): SquawkState {
  return { ...base, channels: { ...base.channels, ...patch } };
}

describe("squawk attention badge", () => {
  it("ignores ambient chatter but flags it with a quiet dot", () => {
    const chatty = withChannels({ general: channel(140), random: channel(12) });
    expect(attentionCount(chatty)).toBe(0);
    expect(hasAmbientUnread(chatty)).toBe(true);
  });

  it("counts @-mentions and the active decision, never friendly DMs", () => {
    const busy: SquawkState = {
      ...withChannels({ general: channel(9, 2), "dm:dana": channel(3, 3) }),
      pendingDmDecision: {
        id: "d1",
        kind: "eod_demo",
        sender: "dana",
        lineId: "x",
        acceptLabel: "Yes",
        declineLabel: "No",
        createdAtSec: seconds(0),
      },
    };
    expect(attentionCount(busy)).toBe(3);
    expect(attentionCount({ ...busy, pendingDmDecision: null })).toBe(2);
    expect(hasAmbientUnread(busy)).toBe(false);
  });
});
