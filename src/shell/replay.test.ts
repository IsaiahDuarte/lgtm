import { describe, expect, it } from "vitest";
import type { Command } from "../core/commands";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { step } from "../core/step";
import { seconds } from "../core/units";
import {
  createReplayRecorder,
  DEFAULT_REPLAY_TICK_DT_SEC,
  REPLAY_VERSION,
  runReplay,
  runReplayWithEvents,
} from "./replay";
import type { ReplayLog } from "./replay";

function runLiveSession(seed: number): { readonly state: GameState; readonly log: ReplayLog } {
  const recorder = createReplayRecorder(seed, DEFAULT_REPLAY_TICK_DT_SEC);
  const dt = seconds(DEFAULT_REPLAY_TICK_DT_SEC);
  let state = createInitialState(seed);

  const tickN = (count: number): void => {
    for (let i = 0; i < count; i += 1) {
      state = step(state, { type: "Tick", dt }).state;
      recorder.recordTick(state.clock.tickCount);
    }
  };

  const dispatch = (command: Command): void => {
    state = step(state, command).state;
    recorder.recordCommand(state.clock.tickCount, command);
  };

  tickN(5);
  dispatch({ type: "Prompt" });
  tickN(20);
  const firstHunk = state.editor.hunks[0];
  if (firstHunk !== undefined) {
    dispatch({ type: "AcceptHunk", hunkId: firstHunk.id });
  }
  dispatch({ type: "CommitHunks" });
  dispatch({ type: "OpenPullRequest" });
  tickN(120);
  const firstPr = state.pipeline.pullRequests[0];
  if (firstPr?.status === "waiting_manual") {
    dispatch({ type: "ManualAdvancePr", prId: firstPr.id });
  }
  tickN(25);
  dispatch({ type: "UpdateSetting", patch: { key: "easyMode", value: true } });
  tickN(15);

  return { state, log: recorder.getLog() };
}

describe("replay recorder and runner", () => {
  it("reproduces the exact final GameState deterministically from seed + command log", () => {
    const live = runLiveSession(2026);
    expect(live.log.version).toBe(REPLAY_VERSION);
    expect(live.log.entries.length).toBeGreaterThan(0);

    const replayed = runReplay(live.log);
    expect(replayed).toEqual(live.state);
    expect(JSON.stringify(replayed)).toBe(JSON.stringify(live.state));
  });

  it("handles multiple commands at the same tickCount and trailing ticks after the last command", () => {
    const recorder = createReplayRecorder(99);
    let state = createInitialState(99);
    const dt = seconds(DEFAULT_REPLAY_TICK_DT_SEC);

    state = step(state, { type: "Tick", dt }).state;
    recorder.recordTick(state.clock.tickCount);

    const cmds: readonly Command[] = [
      { type: "Prompt" },
      { type: "DismissTip", tipId: "tip_first_prompt" },
      { type: "SquawkMarkChannelRead", channelId: "general" },
    ];
    for (const cmd of cmds) {
      state = step(state, cmd).state;
      recorder.recordCommand(state.clock.tickCount, cmd);
    }

    for (let i = 0; i < 8; i += 1) {
      state = step(state, { type: "Tick", dt }).state;
      recorder.recordTick(state.clock.tickCount);
    }

    const replayed = runReplayWithEvents(recorder.getLog());
    expect(replayed.state).toEqual(state);
    expect(replayed.state.clock.tickCount).toBe(9);
    expect(replayed.events.some((ev) => ev.type === "HunkStreamed")).toBe(true);
  });

  it("supports minimal ReplayLog objects without optional finalTickCount or tickDtSec", () => {
    const minimalLog: ReplayLog = {
      version: 1,
      seed: 7,
      entries: [
        { tickCount: 3, command: { type: "Prompt" } },
        { tickCount: 3, command: { type: "DismissTip", tipId: "tip_welcome" } },
      ],
    };

    const replayed = runReplay(minimalLog);
    expect(replayed.clock.tickCount).toBe(3);
    expect(replayed.editor.hunks.length).toBe(1);
    expect(replayed.tutorial.dismissedTips).toContain("tip_welcome");
  });

  it("supports JSON serialization round-trip and recorder reset", () => {
    const recorder = createReplayRecorder(12);
    recorder.recordTick(4);
    recorder.recordCommand(4, { type: "Prompt" });
    const json = recorder.exportJson();
    expect(json).toContain('"version":1');
    expect(json).toContain('"seed":12');

    recorder.reset(42);
    expect(recorder.getLog()).toEqual({
      version: 1,
      seed: 42,
      entries: [],
      finalTickCount: 0,
      tickDtSec: DEFAULT_REPLAY_TICK_DT_SEC,
    });
  });

  it("rejects out-of-order tickCounts via invariant", () => {
    const recorder = createReplayRecorder(5);
    recorder.recordTick(10);
    expect(() => {
      recorder.recordTick(9);
    }).toThrow(/non-decreasing/);

    const badLog: ReplayLog = {
      version: 1,
      seed: 5,
      entries: [
        { tickCount: 5, command: { type: "Prompt" } },
        { tickCount: 3, command: { type: "CommitHunks" } },
      ],
    };
    expect(() => runReplay(badLog)).toThrow(/tickCount/);
  });
});
