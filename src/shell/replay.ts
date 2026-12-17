import { invariant } from "../core/assert";
import type { Command } from "../core/commands";
import type { DomainEvent } from "../core/events";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { step } from "../core/step";
import type { StepResult } from "../core/step-result";
import { seconds } from "../core/units";
import type { Seconds } from "../core/units";

/** Schema version for deterministic replay logs (engineering.md §6). */
export const REPLAY_VERSION = 1;

/** Default fixed-tick duration (10 Hz) assumed when a ReplayLog omits tickDtSec. */
export const DEFAULT_REPLAY_TICK_DT_SEC = 0.1;

/** Any player/meta command recorded explicitly in a replay log (Ticks are compressed by tickCount). */
export type ReplayCommand = Exclude<Command, { readonly type: "Tick" }>;

/** Single timestamped player command anchored to the simulation's monotonic tickCount. */
export interface ReplayEntry {
  readonly tickCount: number;
  readonly command: ReplayCommand;
}

/** Portable, JSON-serializable command log that reproduces a session from seed + commands. */
export interface ReplayLog {
  readonly version: 1;
  readonly seed: number;
  readonly entries: readonly ReplayEntry[];
  readonly finalTickCount?: number;
  readonly tickDtSec?: number;
}

/** Stateful recorder attached to the shell to capture deterministic replays during play. */
export interface ReplayRecorder {
  recordTick(tickCount: number): void;
  recordCommand(tickCount: number, command: Command): void;
  getLog(): ReplayLog;
  exportJson(): string;
  reset(nextSeed: number, initialTickCount?: number): void;
}

function advanceTicksTo(
  state: GameState,
  targetTickCount: number,
  dt: Seconds,
  events: DomainEvent[],
): GameState {
  let current = state;
  while (current.clock.tickCount < targetTickCount) {
    const res = step(current, { type: "Tick", dt });
    current = res.state;
    if (res.events.length > 0) events.push(...res.events);
  }
  return current;
}

function assertValidNonDecreasingTick(tickCount: number, minTickCount: number): void {
  invariant(
    Number.isInteger(tickCount) && tickCount >= minTickCount,
    "Replay tickCount must be a non-decreasing integer",
  );
}

function assertValidResetArgs(nextSeed: number, initialTickCount: number): void {
  invariant(Number.isFinite(nextSeed), "Replay seed must be finite");
  invariant(
    Number.isInteger(initialTickCount) && initialTickCount >= 0,
    "initialTickCount must be a non-negative integer",
  );
}

/** Creates a ReplayRecorder tracking non-Tick player commands and total tickCount for a seed. */
export function createReplayRecorder(
  seed: number,
  tickDtSec = DEFAULT_REPLAY_TICK_DT_SEC,
): ReplayRecorder {
  invariant(Number.isFinite(seed), "Replay seed must be finite");
  invariant(Number.isFinite(tickDtSec) && tickDtSec > 0, "Replay tickDtSec must be finite and > 0");

  let currentSeed = seed;
  let finalTickCount = 0;
  let entries: ReplayEntry[] = [];

  const buildLog = (): ReplayLog => ({
    version: REPLAY_VERSION,
    seed: currentSeed,
    entries: [...entries],
    finalTickCount,
    tickDtSec,
  });

  return {
    recordTick(tickCount: number): void {
      assertValidNonDecreasingTick(tickCount, finalTickCount);
      finalTickCount = tickCount;
    },
    recordCommand(tickCount: number, command: Command): void {
      assertValidNonDecreasingTick(tickCount, finalTickCount);
      finalTickCount = tickCount;
      if (command.type !== "Tick") entries.push({ tickCount, command });
    },
    getLog: buildLog,
    exportJson: () => JSON.stringify(buildLog()),
    reset(nextSeed: number, initialTickCount = 0): void {
      assertValidResetArgs(nextSeed, initialTickCount);
      currentSeed = nextSeed;
      finalTickCount = initialTickCount;
      entries = [];
    },
  };
}

/** Replays a ReplayLog from initial state (or createInitialState(seed)) and returns state + events. */
export function runReplayWithEvents(log: ReplayLog, initialState?: GameState): StepResult {
  invariant(Number.isFinite(log.seed), "ReplayLog seed must be finite");
  const rawDt = log.tickDtSec ?? DEFAULT_REPLAY_TICK_DT_SEC;
  invariant(Number.isFinite(rawDt) && rawDt > 0, "ReplayLog tickDtSec must be finite and > 0");
  const dt = seconds(rawDt);

  let current = initialState ?? createInitialState(log.seed);
  const events: DomainEvent[] = [];

  for (const entry of log.entries) {
    invariant(
      Number.isInteger(entry.tickCount) && entry.tickCount >= current.clock.tickCount,
      `ReplayEntry tickCount (${String(entry.tickCount)}) must be >= current tickCount (${String(current.clock.tickCount)})`,
    );
    current = advanceTicksTo(current, entry.tickCount, dt, events);
    const res = step(current, entry.command);
    current = res.state;
    if (res.events.length > 0) events.push(...res.events);
  }

  const targetFinalTick = log.finalTickCount ?? current.clock.tickCount;
  invariant(
    Number.isInteger(targetFinalTick) && targetFinalTick >= current.clock.tickCount,
    "ReplayLog finalTickCount must be >= last entry tickCount",
  );
  current = advanceTicksTo(current, targetFinalTick, dt, events);
  return { state: current, events };
}

/** Deterministically replays a ReplayLog and returns the exact reproduced final GameState. */
export function runReplay(log: ReplayLog, initialState?: GameState): GameState {
  return runReplayWithEvents(log, initialState).state;
}
