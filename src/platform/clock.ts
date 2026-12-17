import { invariant } from "../core/assert";

/** Callback invoked on each animation frame with a monotonic millisecond timestamp. */
export type FrameCallback = (timestampMs: number) => void;

/** Opaque numeric handle used to cancel a scheduled animation frame. */
export type FrameHandle = number;

/** Thin time and animation-frame adapter used by src/shell/. */
export interface Clock {
  nowMs(): number;
  perfNowMs(): number;
  requestFrame(callback: FrameCallback): FrameHandle;
  cancelFrame(handle: FrameHandle): void;
}

/** Deterministic controllable Clock for unit and loop tests. */
export interface FakeClock extends Clock {
  advance(deltaMs: number): void;
  setNowMs(epochMs: number): void;
  stepFrame(deltaMs?: number): number;
  pendingFrameCount(): number;
}

const FALLBACK_FRAME_MS = 16;

function readPerfNow(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/** Creates a browser Clock backed by Date.now, performance.now, and requestAnimationFrame. */
export function createBrowserClock(): Clock {
  let nextFallbackId = 1;
  const fallbackTimers = new Map<FrameHandle, ReturnType<typeof setTimeout>>();

  return {
    nowMs: () => Date.now(),
    perfNowMs: readPerfNow,
    requestFrame(callback: FrameCallback): FrameHandle {
      if (typeof globalThis.requestAnimationFrame === "function") {
        return globalThis.requestAnimationFrame(callback);
      }
      const handle = nextFallbackId;
      nextFallbackId += 1;
      const timer = setTimeout(() => {
        fallbackTimers.delete(handle);
        callback(readPerfNow());
      }, FALLBACK_FRAME_MS);
      fallbackTimers.set(handle, timer);
      return handle;
    },
    cancelFrame(handle: FrameHandle): void {
      if (typeof globalThis.cancelAnimationFrame === "function") {
        globalThis.cancelAnimationFrame(handle);
        return;
      }
      const timer = fallbackTimers.get(handle);
      if (timer !== undefined) {
        clearTimeout(timer);
        fallbackTimers.delete(handle);
      }
    },
  };
}

function flushScheduledFrames(
  scheduled: Map<FrameHandle, FrameCallback>,
  timestampMs: number,
): number {
  const batch = Array.from(scheduled.values());
  scheduled.clear();
  for (const callback of batch) {
    callback(timestampMs);
  }
  return batch.length;
}

/** Creates a deterministic FakeClock with manual time advance and frame stepping. */
export function createFakeClock(initialNowMs = 0, initialPerfMs = 0): FakeClock {
  invariant(Number.isFinite(initialNowMs), "initialNowMs must be finite");
  invariant(Number.isFinite(initialPerfMs), "initialPerfMs must be finite");

  let currentNowMs = initialNowMs;
  let currentPerfMs = initialPerfMs;
  let nextHandle = 1;
  const scheduled = new Map<FrameHandle, FrameCallback>();

  function advance(deltaMs: number): void {
    invariant(Number.isFinite(deltaMs) && deltaMs >= 0, "deltaMs must be finite and >= 0");
    currentNowMs += deltaMs;
    currentPerfMs += deltaMs;
  }

  return {
    nowMs: () => currentNowMs,
    perfNowMs: () => currentPerfMs,
    requestFrame(callback: FrameCallback): FrameHandle {
      const handle = nextHandle;
      nextHandle += 1;
      scheduled.set(handle, callback);
      return handle;
    },
    cancelFrame(handle: FrameHandle): void {
      scheduled.delete(handle);
    },
    advance,
    setNowMs(epochMs: number): void {
      invariant(Number.isFinite(epochMs), "epochMs must be finite");
      currentNowMs = epochMs;
    },
    stepFrame(deltaMs = FALLBACK_FRAME_MS): number {
      advance(deltaMs);
      return flushScheduledFrames(scheduled, currentPerfMs);
    },
    pendingFrameCount: () => scheduled.size,
  };
}
