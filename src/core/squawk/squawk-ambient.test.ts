import { describe, expect, it } from "vitest";
import { ALL_SQUAWK_LINES } from "../content/catalog";
import { CORE_TUNING } from "../content/events";
import type { ActNumber } from "../domain-types";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { seconds } from "../units";
import { tickSquawkAmbient } from "./squawk-ambient";

function engagedState(act: ActNumber, elapsedSec: number): GameState {
  const base = createInitialState(7);
  return {
    ...base,
    clock: { ...base.clock, act, elapsedSec: seconds(elapsedSec) },
    stats: { ...base.stats, hunksAccepted: 3 },
  };
}

interface AmbientPost {
  readonly lineId: string;
  readonly atSec: number;
}

interface AmbientRun {
  readonly posts: readonly AmbientPost[];
  readonly peekLineIds: readonly string[];
}

function postedLineId(state: GameState, channelId: string, messageId: string): string | undefined {
  const channel = Object.entries(state.squawk.channels).find(([id]) => id === channelId)?.[1];
  return channel?.messages.find((message) => message.id === messageId)?.lineId;
}

/** Ticks calm ambient Squawk once per second, collecting real posts and calm peeks. */
function runCalmMinutes(act: ActNumber, totalSec: number): AmbientRun {
  let state = engagedState(act, 0);
  const posts: AmbientPost[] = [];
  const peekLineIds: string[] = [];
  for (let sec = 1; sec <= totalSec; sec += 1) {
    const result = tickSquawkAmbient({
      ...state,
      clock: { ...state.clock, elapsedSec: seconds(sec) },
    });
    state = result.state;
    const ticked = state;
    for (const event of result.events) {
      const lineId =
        event.type === "SquawkMessagePosted"
          ? postedLineId(ticked, event.channelId, event.messageId)
          : undefined;
      if (lineId !== undefined) posts.push({ lineId, atSec: sec });
      const banner =
        event.type === "SquawkBannerShown"
          ? ticked.squawk.activeBanners.find((item) => item.id === event.bannerId)
          : undefined;
      if (banner?.priority === "normal") peekLineIds.push(banner.lineId);
    }
  }
  return { posts, peekLineIds };
}

describe("tickSquawkAmbient: lively calm banter that is actually seen", () => {
  it("posts banter every ambientBanterCooldownSec once the player has engaged", () => {
    const cooldown = CORE_TUNING.squawk.ambientBanterCooldownSec;
    expect(cooldown).toBeLessThanOrEqual(20);
    const early = tickSquawkAmbient(engagedState(1, cooldown - 1));
    expect(early.events).toEqual([]);
    const due = tickSquawkAmbient(engagedState(1, cooldown + 1));
    expect(due.events.some((event) => event.type === "SquawkMessagePosted")).toBe(true);
  });

  it("stays silent before the first accepted hunk or shipped ticket", () => {
    const base = createInitialState(7);
    const idle: GameState = { ...base, clock: { ...base.clock, elapsedSec: seconds(90) } };
    expect(tickSquawkAmbient(idle).events).toEqual([]);
  });

  it.each([1, 2, 3] as const)(
    "Act %i: ~10 minutes of calm play surfaces lively banter as calm peeks, never repeating within the dedup window",
    (act) => {
      const run = runCalmMinutes(act, 600);
      expect(run.posts.length).toBeGreaterThanOrEqual(18);
      expect(new Set(run.posts.map((post) => post.lineId)).size).toBeGreaterThanOrEqual(15);
      const lastSeen = new Map<string, number>();
      for (const post of run.posts) {
        const prev = lastSeen.get(post.lineId);
        if (prev !== undefined) {
          expect(post.atSec - prev).toBeGreaterThanOrEqual(
            CORE_TUNING.squawk.duplicateLineCooldownSec,
          );
        }
        lastSeen.set(post.lineId, post.atSec);
      }
      expect(run.peekLineIds.length).toBeGreaterThanOrEqual(10);
      for (const id of run.peekLineIds) {
        const line = ALL_SQUAWK_LINES.find((item) => item.id === id);
        expect(line?.priority).toBe("normal");
      }
    },
  );
});
