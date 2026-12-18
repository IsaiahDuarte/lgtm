import { describe, expect, it } from "vitest";
import { CORE_TUNING } from "../content/events";
import type { SquawkLineDef } from "../content/schemas";
import { createInitialState } from "../state";
import { step } from "../step";
import { seconds } from "../units";
import { triggerSquawk } from "./squawk";

const STATIC_BANTER_POOL: readonly SquawkLineDef[] = [
  {
    id: "sq-dedup-banter-1",
    act: 1,
    channelId: "random",
    sender: "dana",
    maskedText: "Coffee machine is making noises again.",
    isBannerWorthy: false,
    priority: "normal",
    trigger: { kind: "ambient_banter" },
  },
];

const DUPLICATE_TEXT_LINE: readonly SquawkLineDef[] = [
  {
    id: "sq-priya-clone",
    act: 1,
    channelId: "dm:priya",
    sender: "priya",
    maskedText: "hi. I review your PRs. please read them first.",
    isBannerWorthy: false,
    priority: "normal",
    trigger: { kind: "ambient_banter" },
  },
];

describe("Squawk duplicate-line guard", () => {
  it("never duplicates Priya's intro line even if game_start retriggers 48 minutes later", () => {
    const start = step(createInitialState(22), { type: "Tick", dt: seconds(1) });
    const priyaInitial = start.state.squawk.channels["dm:priya"]?.messages ?? [];
    expect(priyaInitial.filter((m) => m.lineId === "sq-act1-welcome-priya")).toHaveLength(1);

    const laterMissingBeat = {
      ...start.state,
      clock: { ...start.state.clock, elapsedSec: seconds(2880) },
      story: { ...start.state.story, firedBeatIds: [] },
    };
    const retry = triggerSquawk(laterMissingBeat, { kind: "game_start" });
    const priyaAfter = retry.state.squawk.channels["dm:priya"]?.messages ?? [];
    expect(priyaAfter.filter((m) => m.lineId === "sq-act1-welcome-priya")).toHaveLength(1);

    // Even a different lineId with identical text cannot repost Priya's line within cooldown
    const cloneAttempt = triggerSquawk(
      start.state,
      { kind: "ambient_banter" },
      undefined,
      DUPLICATE_TEXT_LINE,
    );
    expect(cloneAttempt.events).toEqual([]);
  });

  it("suppresses identical ambient banter within duplicateLineCooldownSec and allows it after cooldown", () => {
    const base = createInitialState(23);
    const first = triggerSquawk(base, { kind: "ambient_banter" }, undefined, STATIC_BANTER_POOL);
    expect(first.events.some((e) => e.type === "SquawkMessagePosted")).toBe(true);

    const withinCooldown = triggerSquawk(
      first.state,
      { kind: "ambient_banter" },
      undefined,
      STATIC_BANTER_POOL,
    );
    expect(withinCooldown.events).toEqual([]);

    const pastCooldown = {
      ...first.state,
      clock: {
        ...first.state.clock,
        elapsedSec: seconds(CORE_TUNING.squawk.duplicateLineCooldownSec + 10),
      },
      squawk: { ...first.state.squawk, recentLineIds: [] },
    };
    const allowed = triggerSquawk(
      pastCooldown,
      { kind: "ambient_banter" },
      undefined,
      STATIC_BANTER_POOL,
    );
    expect(allowed.events.some((e) => e.type === "SquawkMessagePosted")).toBe(true);
  });
});
