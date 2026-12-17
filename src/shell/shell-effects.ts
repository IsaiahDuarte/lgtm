import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import type { Haptics } from "../platform/haptics";
import type { PlaytestLog } from "../platform/playtest-log";
import type { DevicePreferences, SaveSlotId } from "../platform/storage";
import { MAX_RECENT_EVENTS, STEP_TIMING_WINDOW } from "./shell-types";
import type {
  DebugSnapshot,
  LifecycleTarget,
  ShellAudioEngine,
  SoundDispatcher,
} from "./shell-types";

/** Parameters for dispatching domain-event side effects across platform adapters. */
export interface EffectDispatchContext {
  readonly haptics: Haptics;
  readonly playtestLog: PlaytestLog;
  readonly soundDispatcher: SoundDispatcher | undefined;
  readonly audioUnlocked: boolean;
  readonly nowMs: number;
}

/** Rolling debug metrics tracker for step() duration and recent DomainEvents. */
export interface DebugMetricsTracker {
  recordStep(stepDurationMs: number, events: readonly DomainEvent[]): void;
  buildSnapshot(
    state: GameState,
    meta: {
      readonly speedMultiplier: number;
      readonly activeSlot: SaveSlotId;
      readonly dirty: boolean;
      readonly audioUnlocked: boolean;
    },
  ): DebugSnapshot;
  reset(): void;
}

/** Syncs device preferences to platform haptics and audio gain buses. */
export function applyPreferencesToPlatform(
  prefs: DevicePreferences,
  haptics: Haptics,
  audioEngine: ShellAudioEngine,
): void {
  haptics.setEnabled(prefs.haptics);
  audioEngine.setVolumes({
    keyboardVolume: prefs.keyboardVolume,
    sfxVolume: prefs.sfxVolume,
  });
}

function triggerHapticsForEvent(event: DomainEvent, haptics: Haptics): void {
  if (event.type === "CommitLanded" || event.type === "TicketShipped") {
    haptics.stamp();
  } else if (event.type === "IncidentTriggered") {
    haptics.incident();
  }
}

function triggerSoundSafely(
  dispatcher: SoundDispatcher,
  event: DomainEvent,
  state: GameState,
): void {
  try {
    dispatcher(event, state);
  } catch {
    // Sound failures must never interrupt simulation or saves (engineering.md §3).
  }
}

/** Records domain events in playtest log and triggers haptics + post-unlock sound effects. */
export function dispatchEventEffects(
  events: readonly DomainEvent[],
  state: GameState,
  ctx: EffectDispatchContext,
): void {
  if (events.length === 0) return;
  ctx.playtestLog.recordDomainEvents(events, state, ctx.nowMs);
  for (const event of events) {
    triggerHapticsForEvent(event, ctx.haptics);
    if (ctx.audioUnlocked && ctx.soundDispatcher !== undefined) {
      triggerSoundSafely(ctx.soundDispatcher, event, state);
    }
  }
}

/** Creates a browser LifecycleTarget backed by window.pagehide and document.visibilitychange. */
export function createBrowserLifecycleTarget(): LifecycleTarget | null {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return null;
  }
  return {
    addPageHideListener(handler: () => void): () => void {
      window.addEventListener("pagehide", handler);
      return () => {
        window.removeEventListener("pagehide", handler);
      };
    },
    addVisibilityHiddenListener(handler: () => void): () => void {
      const onVisibilityChange = (): void => {
        if (document.visibilityState === "hidden") handler();
      };
      document.addEventListener("visibilitychange", onVisibilityChange);
      return () => {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      };
    },
  };
}

/** Attaches pagehide and hidden visibilitychange flush handlers and returns a single cleanup fn. */
export function bindLifecycleFlush(
  target: LifecycleTarget | null,
  onFlush: () => void,
): () => void {
  if (target === null) {
    return () => {
      // No lifecycle target available (e.g. headless Node test environment).
    };
  }
  const detachPageHide = target.addPageHideListener(onFlush);
  const detachVisibility = target.addVisibilityHiddenListener(onFlush);
  return () => {
    detachPageHide();
    detachVisibility();
  };
}

function countTotalRngDraws(state: GameState): number {
  let total = state.rng.counter;
  for (const streamCount of Object.values(state.rng.streams)) {
    if (typeof streamCount === "number") total += streamCount;
  }
  return total;
}

function trimToTail(items: unknown[], maxLen: number): void {
  if (items.length > maxLen) {
    items.splice(0, items.length - maxLen);
  }
}

function computeAverage(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const total = values.reduce((acc, item) => acc + item, 0);
  return total / values.length;
}

/** Creates a bounded debug metrics tracker for step timing averages and recent domain events. */
export function createDebugMetrics(): DebugMetricsTracker {
  let stepDurationsMs: number[] = [];
  let recentEvents: DomainEvent[] = [];

  return {
    recordStep(stepDurationMs: number, events: readonly DomainEvent[]): void {
      if (Number.isFinite(stepDurationMs) && stepDurationMs >= 0) {
        stepDurationsMs.push(stepDurationMs);
        trimToTail(stepDurationsMs, STEP_TIMING_WINDOW);
      }
      if (events.length > 0) {
        recentEvents.push(...events);
        trimToTail(recentEvents, MAX_RECENT_EVENTS);
      }
    },
    buildSnapshot(state, meta): DebugSnapshot {
      const activeSec = state.stats.activeTimeSec;
      const deadTimePct = activeSec > 0 ? (state.stats.deadTimeSec / activeSec) * 100 : 0;
      return {
        tickCount: state.clock.tickCount,
        elapsedSec: state.clock.elapsedSec,
        avgStepMs: computeAverage(stepDurationsMs),
        deadTimePct,
        rngSeed: state.rng.seed,
        rngCounter: countTotalRngDraws(state),
        speedMultiplier: meta.speedMultiplier,
        activeSlot: meta.activeSlot,
        dirty: meta.dirty,
        audioUnlocked: meta.audioUnlocked,
        recentEvents: [...recentEvents],
      };
    },
    reset(): void {
      stepDurationsMs = [];
      recentEvents = [];
    },
  };
}
