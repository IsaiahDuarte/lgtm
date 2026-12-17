import type { Command } from "../core/commands";
import type { DomainEvent } from "../core/events";
import { step } from "../core/step";
import type { StepResult } from "../core/step-result";
import { seconds } from "../core/units";
import { MAX_SPEED_MULTIPLIER } from "./debug-params";
import { loadSlotForShell } from "./shell-boot";
import { bindLifecycleFlush, createBrowserLifecycleTarget } from "./shell-effects";
import {
  applyLoadedSlot,
  buildShellRuntime,
  flushDirtySave,
  importSlotJson,
  notifyListeners,
  resetTargetSlot,
  runEffectDispatch,
  switchActiveSlot,
  updatePrefs,
} from "./shell-runtime";
import type { ShellRuntime } from "./shell-runtime";
import { FIXED_DT_SEC, MAX_FRAME_DELTA_SEC } from "./shell-types";
import type { FrameListener, GameShell, GameShellOptions, LifecycleTarget } from "./shell-types";

export {
  DEFAULT_APP_VERSION,
  DEFAULT_AUTOSAVE_INTERVAL_MS,
  DEFAULT_SEED,
  FIXED_DT_SEC,
  MAX_FRAME_DELTA_SEC,
} from "./shell-types";
export type {
  CorruptSaveNotice,
  DebugSnapshot,
  FrameListener,
  GameShell,
  GameShellOptions,
  LifecycleTarget,
  ShellAudioEngine,
  SoundDispatcher,
  StorageErrorNotice,
} from "./shell-types";

const FIXED_TICK_DT = seconds(FIXED_DT_SEC);
const ACCUMULATOR_EPSILON_SEC = 1e-9;
const MAX_STEPS_PER_FRAME = Math.ceil((MAX_FRAME_DELTA_SEC * MAX_SPEED_MULTIPLIER) / FIXED_DT_SEC);

function runFixedTickSteps(rt: ShellRuntime): readonly DomainEvent[] {
  const frameEvents: DomainEvent[] = [];
  let stepsRun = 0;

  while (
    rt.accumulatorSec >= FIXED_DT_SEC - ACCUMULATOR_EPSILON_SEC &&
    stepsRun < MAX_STEPS_PER_FRAME
  ) {
    const t0 = rt.clock.perfNowMs();
    const res = step(rt.state, { type: "Tick", dt: FIXED_TICK_DT });
    const stepMs = Math.max(0, rt.clock.perfNowMs() - t0);

    rt.state = res.state;
    if (res.events.length > 0) frameEvents.push(...res.events);
    rt.replayRecorder.recordTick(rt.state.clock.tickCount);
    rt.metrics.recordStep(stepMs, res.events);
    rt.accumulatorSec = Math.max(0, rt.accumulatorSec - FIXED_DT_SEC);
    stepsRun += 1;
  }

  if (stepsRun > 0 && !rt.saveLockedForCorruptSlot) {
    rt.dirty = true;
  }
  return frameEvents;
}

function scheduleNextFrameIfActive(rt: ShellRuntime): void {
  if (!rt.running || rt.destroyed) return;
  rt.frameHandle = rt.clock.requestFrame((nextTs) => {
    onAnimationFrame(rt, nextTs);
  });
}

function onAnimationFrame(rt: ShellRuntime, timestampMs: number): void {
  rt.frameHandle = null;
  if (rt.destroyed || !rt.running) return;

  const prevMs = rt.lastFrameMs ?? timestampMs;
  const rawDeltaSec = Math.max(0, (timestampMs - prevMs) / 1000);
  const clampedDeltaSec = Math.min(MAX_FRAME_DELTA_SEC, rawDeltaSec);
  rt.lastFrameMs = timestampMs;
  rt.accumulatorSec += clampedDeltaSec * rt.debugParams.speedMultiplier;

  const frameEvents = runFixedTickSteps(rt);
  runEffectDispatch(rt, frameEvents);
  notifyListeners(rt, frameEvents);

  if (
    rt.dirty &&
    !rt.saveLockedForCorruptSlot &&
    rt.clock.nowMs() - rt.lastSaveMs >= rt.autosaveIntervalMs
  ) {
    flushDirtySave(rt);
  }

  scheduleNextFrameIfActive(rt);
}

function startLoop(rt: ShellRuntime): void {
  if (rt.destroyed || rt.running) return;
  rt.running = true;
  rt.lastFrameMs = rt.clock.perfNowMs();
  rt.frameHandle = rt.clock.requestFrame((ts) => {
    onAnimationFrame(rt, ts);
  });
}

function stopLoop(rt: ShellRuntime): void {
  rt.running = false;
  if (rt.frameHandle !== null) {
    rt.clock.cancelFrame(rt.frameHandle);
    rt.frameHandle = null;
  }
  rt.lastFrameMs = null;
}

function dispatchCommand(rt: ShellRuntime, command: Command): StepResult {
  if (rt.destroyed) {
    return { state: rt.state, events: [] };
  }
  if (command.type !== "Tick" && !rt.audioUnlocked && rt.audioEngine.unlock()) {
    rt.audioUnlocked = true;
  }

  const t0 = rt.clock.perfNowMs();
  const result = step(rt.state, command);
  const stepMs = Math.max(0, rt.clock.perfNowMs() - t0);

  rt.state = result.state;
  rt.replayRecorder.recordCommand(rt.state.clock.tickCount, command);
  rt.metrics.recordStep(stepMs, result.events);
  if (!rt.saveLockedForCorruptSlot) rt.dirty = true;

  runEffectDispatch(rt, result.events);
  notifyListeners(rt, result.events);
  return result;
}

function destroyShell(rt: ShellRuntime): void {
  if (rt.destroyed) return;
  rt.destroyed = true;
  flushDirtySave(rt);
  rt.playtestLog.record("session_end", rt.state.clock.elapsedSec, rt.clock.nowMs(), {
    slot: rt.activeSlot,
    act: rt.state.clock.act,
  });
  stopLoop(rt);
  rt.detachLifecycle();
  rt.audioEngine.dispose();
  rt.listeners.clear();
}

function exportLog(rt: ShellRuntime): string {
  rt.playtestLog.syncActivityTime(rt.state.stats.activeTimeSec, rt.state.stats.deadTimeSec);
  return rt.playtestLog.exportPlaytestLogJson({
    appVersion: rt.appVersion,
    seed: rt.state.rng.seed,
    act: rt.state.clock.act,
    exportedAtMs: rt.clock.nowMs(),
    target: rt.appTarget,
  });
}

function buildSnapshot(rt: ShellRuntime) {
  return rt.metrics.buildSnapshot(rt.state, {
    speedMultiplier: rt.debugParams.speedMultiplier,
    activeSlot: rt.activeSlot,
    dirty: rt.dirty,
    audioUnlocked: rt.audioUnlocked,
  });
}

function subscribeListener(rt: ShellRuntime, listener: FrameListener): () => void {
  rt.listeners.add(listener);
  return () => {
    rt.listeners.delete(listener);
  };
}

function buildPublicShellApi(rt: ShellRuntime): GameShell {
  return {
    start: () => {
      startLoop(rt);
    },
    stop: () => {
      stopLoop(rt);
    },
    destroy: () => {
      destroyShell(rt);
    },
    subscribe: (listener) => subscribeListener(rt, listener),
    dispatch: (command) => dispatchCommand(rt, command),
    flushSave: () => flushDirtySave(rt),
    switchSlot: (slot) => switchActiveSlot(rt, slot),
    resetSlot: (slot, seed) => resetTargetSlot(rt, slot, seed),
    exportActiveSlot: () => rt.storage.exportSlotJson(rt.state, rt.clock.nowMs()),
    importIntoActiveSlot: (rawJson) => importSlotJson(rt, rawJson),
    listSlots: () => rt.storage.listSlots(),
    updatePreferences: (patch) => updatePrefs(rt, patch),
    getPreferences: () => ({ ...rt.preferences }),
    exportPlaytestLog: () => exportLog(rt),
    getState: () => rt.state,
    getActiveSlot: () => rt.activeSlot,
    getOfflineSummary: () => rt.offlineSummary,
    getCorruptSaveNotice: () => rt.corruptSaveNotice,
    getReplayLog: () => rt.replayRecorder.getLog(),
    getDebugSnapshot: () => buildSnapshot(rt),
  };
}

/**
 * Creates the 10 Hz fixed-tick imperative game shell wiring core.step(), offline catch-up,
 * autosave/pagehide persistence, haptics, post-unlock audio dispatch, replays, and debug metrics.
 */
export function createGameShell(options: GameShellOptions = {}): GameShell {
  const rt = buildShellRuntime(options);
  const loaded = loadSlotForShell(
    rt.activeSlot,
    rt.storage,
    rt.clock.nowMs(),
    rt.defaultSeed,
    rt.debugParams,
    true,
  );
  applyLoadedSlot(rt, loaded, false);
  rt.playtestLog.record("session_start", rt.state.clock.elapsedSec, rt.clock.nowMs(), {
    slot: rt.activeSlot,
    act: rt.state.clock.act,
  });

  const target: LifecycleTarget | null =
    options.lifecycleTarget !== undefined
      ? options.lifecycleTarget
      : createBrowserLifecycleTarget();
  rt.detachLifecycle = bindLifecycleFlush(target, () => {
    flushDirtySave(rt);
  });

  if (options.autoStart !== false) {
    startLoop(rt);
  }
  return buildPublicShellApi(rt);
}
