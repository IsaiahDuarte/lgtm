import { describe, expect, it } from "vitest";
import type { DomainEvent } from "../core/events";
import type { SquawkChannelId, SquawkMessage } from "../core/squawk-types";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { seconds } from "../core/units";
import {
  advanceTicker,
  INITIAL_TICKER_CURSOR,
  isTickerMuted,
  isTickerRevealed,
  latestTickerLine,
  TICKER_MIN_GAP_SEC,
  tickerAriaLabel,
} from "./ticker-model";

function makeMessage(
  id: string,
  sender: SquawkMessage["sender"] = "dana",
  createdAtSec = 10,
  reactive?: true,
): SquawkMessage {
  return {
    id,
    sender,
    lineId: "game_start_dana",
    createdAtSec: seconds(createdAtSec),
    reactions: {},
    ...(reactive ? { reactive: true } : {}),
  };
}

function withMessages(
  base: GameState,
  channelId: SquawkChannelId,
  messages: readonly SquawkMessage[],
  elapsedSec = 20,
): GameState {
  const existing = base.squawk.channels[channelId];
  return {
    ...base,
    clock: { ...base.clock, elapsedSec: seconds(elapsedSec) },
    squawk: {
      ...base.squawk,
      channels: {
        ...base.squawk.channels,
        [channelId]: {
          unreadCount: existing?.unreadCount ?? 0,
          mentionCount: existing?.mentionCount ?? 0,
          messages,
        },
      },
    },
  };
}

function posted(channelId: SquawkChannelId, messageId: string, reactive?: true): DomainEvent {
  return {
    type: "SquawkMessagePosted",
    channelId,
    messageId,
    ...(reactive ? { reactive: true } : {}),
  };
}

describe("ticker-model", () => {
  it("stays hidden at Act 1 second 0 and reveals after the first shipped ticket", () => {
    const fresh = createInitialState(1);
    expect(isTickerRevealed(fresh)).toBe(false);
    expect(isTickerRevealed({ ...fresh, stats: { ...fresh.stats, ticketsShipped: 1 } })).toBe(true);
    expect(isTickerRevealed({ ...fresh, stats: { ...fresh.stats, careerTicketsShipped: 1 } })).toBe(
      true,
    );
  });

  it("picks every Nth eligible message cycling 3 → 5 → 4 and skips player/DM messages", () => {
    const base = createInitialState(1);
    const msgs = Array.from({ length: 12 }, (_, i) =>
      makeMessage(`m${String(i + 1)}`, "dana", i + 1),
    );
    const playerMsg = makeMessage("p1", "player", 2);
    const dmMsg = makeMessage("dm1", "priya", 3);
    let state = withMessages(base, "general", [...msgs, playerMsg], 10);
    state = withMessages(state, "dm:priya", [dmMsg], 10);

    let cursor = INITIAL_TICKER_CURSOR;
    const skip = advanceTicker(state, [posted("general", "p1"), posted("dm:priya", "dm1")], cursor);
    expect(skip.fresh).toBeNull();
    expect(skip.cursor.sincePick).toBe(0);

    const step1 = advanceTicker(
      state,
      [posted("general", "m1"), posted("general", "m2")],
      skip.cursor,
    );
    expect(step1.fresh).toBeNull();
    const step2 = advanceTicker(state, [posted("general", "m3")], step1.cursor);
    expect(step2.fresh?.message.id).toBe("m3");
    cursor = step2.cursor;

    const afterGap = {
      ...state,
      clock: { ...state.clock, elapsedSec: seconds(10 + TICKER_MIN_GAP_SEC) },
    };
    const step3 = advanceTicker(
      afterGap,
      [
        posted("general", "m4"),
        posted("general", "m5"),
        posted("general", "m6"),
        posted("general", "m7"),
      ],
      cursor,
    );
    expect(step3.fresh).toBeNull();
    const step4 = advanceTicker(afterGap, [posted("general", "m8")], step3.cursor);
    expect(step4.fresh?.message.id).toBe("m8");
  });

  it("prioritizes reactive messages and enforces the 6s cooldown gap", () => {
    const base = createInitialState(1);
    const m1 = makeMessage("r1", "marcus", 10, true);
    const m2 = makeMessage("r2", "priya", 12, true);
    let state = withMessages(base, "random", [m1], 10);
    state = withMessages(state, "incidents", [m2], 10);

    const first = advanceTicker(state, [posted("random", "r1", true)], INITIAL_TICKER_CURSOR);
    expect(first.fresh?.message.id).toBe("r1");

    const tooSoon = { ...state, clock: { ...state.clock, elapsedSec: seconds(12) } };
    const second = advanceTicker(tooSoon, [posted("incidents", "r2", true)], first.cursor);
    expect(second.fresh).toBeNull();
    expect(second.cursor.pending?.message.id).toBe("r2");

    const ready = { ...state, clock: { ...state.clock, elapsedSec: seconds(16) } };
    const third = advanceTicker(ready, [], second.cursor);
    expect(third.fresh?.message.id).toBe("r2");
  });

  it("mutes during Flow State and The Rewrite, and finds the latest seed line", () => {
    const base = createInitialState(1);
    expect(isTickerMuted(base)).toBe(false);
    expect(isTickerMuted({ ...base, flow: { ...base.flow, activeRemainingSec: seconds(5) } })).toBe(
      true,
    );
    expect(
      isTickerMuted({
        ...base,
        v6: {
          ...base.v6,
          rewrite: {
            remainingSec: seconds(20),
            durationSec: seconds(30),
            blocks: [],
            smashed: 0,
            target: 8,
          },
        },
      }),
    ).toBe(true);

    const older = makeMessage("old", "dana", 5);
    const newer = makeMessage("new", "theo", 18);
    let seeded = withMessages(base, "general", [older], 20);
    seeded = withMessages(seeded, "random", [newer], 20);
    expect(latestTickerLine(seeded)?.message.id).toBe("new");
    expect(tickerAriaLabel("Dana", "general", "LGTM")).toBe(
      "Squawk, Dana in general: LGTM. Open channel",
    );
  });
});
