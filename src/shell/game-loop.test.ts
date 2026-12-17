import { describe, expect, it } from "vitest";
import type { DomainEvent } from "../core/events";
import { createFakeClock } from "../platform/clock";
import { createHaptics } from "../platform/haptics";
import type { HapticPattern } from "../platform/haptics";
import { createPlaytestLog } from "../platform/playtest-log";
import { createMemoryStorage, createStorageAdapter } from "../platform/storage";
import { DEFAULT_DEBUG_PARAMS } from "./debug-params";
import { createGameShell, FIXED_DT_SEC } from "./game-loop";
import type { LifecycleTarget, ShellAudioEngine } from "./game-loop";
import { runReplay } from "./replay";

interface FakeAudioController {
  readonly engine: ShellAudioEngine;
  unlockCalls: number;
  disposeCalls: number;
}

function createFakeAudio(canUnlock = true): FakeAudioController {
  let volumes = { keyboardVolume: 0.7, sfxVolume: 0.8 };
  let muted = false;
  const controller: FakeAudioController = {
    unlockCalls: 0,
    disposeCalls: 0,
    engine: {
      unlock(): boolean {
        controller.unlockCalls += 1;
        return canUnlock;
      },
      setVolumes(next): void {
        volumes = { ...next };
      },
      getVolumes: () => ({ ...volumes }),
      setMuted(next): void {
        muted = next;
      },
      isMuted: () => muted,
      dispose(): void {
        controller.disposeCalls += 1;
      },
    },
  };
  return controller;
}

interface FakeLifecycleController {
  readonly target: LifecycleTarget;
  firePageHide(): void;
  fireHidden(): void;
  listenerCount(): number;
}

function createFakeLifecycle(): FakeLifecycleController {
  const pageHide = new Set<() => void>();
  const hidden = new Set<() => void>();
  return {
    target: {
      addPageHideListener(handler) {
        pageHide.add(handler);
        return () => {
          pageHide.delete(handler);
        };
      },
      addVisibilityHiddenListener(handler) {
        hidden.add(handler);
        return () => {
          hidden.delete(handler);
        };
      },
    },
    firePageHide() {
      for (const fn of pageHide) fn();
    },
    fireHidden() {
      for (const fn of hidden) fn();
    },
    listenerCount: () => pageHide.size + hidden.size,
  };
}

describe("createGameShell fixed-tick loop, dispatch, effects, and autosave", () => {
  it("runs a 10 Hz fixed tick, clamps large background deltas to 0.25 s, and honors speedMultiplier", () => {
    const clock = createFakeClock(1_000_000, 0);
    const storage = createStorageAdapter({
      storage: createMemoryStorage(),
      nowMs: () => clock.nowMs(),
    });
    const shell = createGameShell({
      clock,
      storage,
      lifecycleTarget: null,
      defaultSeed: 42,
    });

    const frames: { tickCount: number; alpha: number }[] = [];
    shell.subscribe((state, _events, alpha) => {
      frames.push({ tickCount: state.clock.tickCount, alpha });
    });

    clock.stepFrame(50);
    expect(frames[0]?.tickCount).toBe(0);
    expect(frames[0]?.alpha).toBeCloseTo(0.5, 5);

    clock.stepFrame(50);
    expect(frames[1]?.tickCount).toBe(1);
    expect(shell.getState().clock.elapsedSec).toBeCloseTo(FIXED_DT_SEC, 6);

    // 10-second background gap clamps to 0.25 s -> 2 fixed ticks + 0.05 s remainder.
    clock.stepFrame(10_000);
    expect(shell.getState().clock.tickCount).toBe(3);
    expect(frames[2]?.alpha).toBeCloseTo(0.5, 5);
    shell.destroy();

    const fastClock = createFakeClock(2_000_000, 0);
    const fastShell = createGameShell({
      clock: fastClock,
      storage,
      lifecycleTarget: null,
      debugParams: { ...DEFAULT_DEBUG_PARAMS, speedMultiplier: 5, seed: 7 },
    });
    fastClock.stepFrame(100);
    expect(fastShell.getState().clock.tickCount).toBe(5);
    fastShell.destroy();
  });

  it("gates soundDispatcher behind audioEngine.unlock(), triggers haptics, and produces exact replays", () => {
    const clock = createFakeClock(1_000_000, 0);
    const storage = createStorageAdapter({
      storage: createMemoryStorage(),
      nowMs: () => clock.nowMs(),
    });
    const fakeAudio = createFakeAudio(true);
    const hapticEvents: HapticPattern[] = [];
    const haptics = createHaptics({
      enabled: true,
      backend: {
        trigger(pattern) {
          hapticEvents.push(pattern);
        },
      },
    });
    const soundEvents: DomainEvent["type"][] = [];
    const shell = createGameShell({
      clock,
      storage,
      haptics,
      audioEngine: fakeAudio.engine,
      playtestLog: createPlaytestLog(),
      soundDispatcher: (ev) => {
        soundEvents.push(ev.type);
      },
      lifecycleTarget: null,
      defaultSeed: 2026,
    });

    // First tick emits game_start Squawk events, but audio is NOT unlocked yet.
    clock.stepFrame(100);
    expect(fakeAudio.unlockCalls).toBe(0);
    expect(soundEvents).toEqual([]);

    // Player action unlocks audio and dispatches sound + records replay.
    shell.dispatch({ type: "Prompt" });
    expect(fakeAudio.unlockCalls).toBe(1);
    expect(soundEvents).toContain("HunkStreamed");

    // Stream hunk (1.5 s duration), accept, commit -> CommitLanded triggers haptic stamp.
    for (let i = 0; i < 16; i += 1) {
      clock.stepFrame(100);
    }
    const hunkId = shell.getState().editor.hunks[0]?.id;
    expect(hunkId).toBeDefined();
    if (hunkId !== undefined) {
      shell.dispatch({ type: "AcceptHunk", hunkId });
    }
    shell.dispatch({ type: "CommitHunks" });
    expect(hapticEvents).toContain("stamp");

    // Open PR, advance through CI + review + manual merge + manual deploy -> TicketShipped triggers stamp.
    shell.dispatch({ type: "OpenPullRequest" });
    for (let i = 0; i < 300; i += 1) {
      clock.stepFrame(100);
      const pr = shell.getState().pipeline.pullRequests[0];
      if (pr?.status === "waiting_manual") {
        shell.dispatch({ type: "ManualAdvancePr", prId: pr.id });
      }
      if (pr?.status === "bounced") {
        shell.dispatch({ type: "FixBouncedPr", prId: pr.id });
      }
      if (shell.getState().stats.ticketsShipped > 0) break;
    }
    expect(shell.getState().stats.ticketsShipped).toBe(1);
    expect(hapticEvents.filter((p) => p === "stamp").length).toBeGreaterThanOrEqual(2);

    // Replay log must reproduce the exact live GameState.
    const replayed = runReplay(shell.getReplayLog());
    expect(replayed).toEqual(shell.getState());
    shell.destroy();
  });

  it("autosaves dirty state every 5 s, flushes on pagehide/visibilitychange, and cleans up on destroy", () => {
    const clock = createFakeClock(1_000_000, 0);
    const mem = createMemoryStorage();
    const storage = createStorageAdapter({ storage: mem, nowMs: () => clock.nowMs() });
    const fakeAudio = createFakeAudio(true);
    const lifecycle = createFakeLifecycle();
    const playtestLog = createPlaytestLog();

    const shell = createGameShell({
      clock,
      storage,
      audioEngine: fakeAudio.engine,
      playtestLog,
      lifecycleTarget: lifecycle.target,
      autosaveIntervalMs: 5_000,
      defaultSeed: 123,
    });

    expect(lifecycle.listenerCount()).toBe(2);
    expect(clock.pendingFrameCount()).toBe(1);

    // Advance 2 seconds (below 5 s autosave interval) -> not persisted yet.
    for (let i = 0; i < 20; i += 1) clock.stepFrame(100);
    expect(storage.readSlot(1)).toEqual({ ok: true, value: null });

    // Advance 3 more seconds (reaches 5 s) -> autosaves automatically.
    for (let i = 0; i < 30; i += 1) clock.stepFrame(100);
    const afterAutosave = storage.readSlot(1);
    expect(afterAutosave.ok).toBe(true);
    if (afterAutosave.ok) {
      expect(afterAutosave.value?.state.clock.tickCount).toBe(50);
    }

    // Mutate via command, then flush via pagehide and visibilitychange.
    shell.dispatch({ type: "Prompt" });
    expect(shell.getDebugSnapshot().dirty).toBe(true);
    lifecycle.firePageHide();
    expect(shell.getDebugSnapshot().dirty).toBe(false);

    clock.stepFrame(100);
    expect(shell.getDebugSnapshot().dirty).toBe(true);
    lifecycle.fireHidden();
    expect(shell.getDebugSnapshot().dirty).toBe(false);

    // Export playtest log & check debug snapshot.
    const snap = shell.getDebugSnapshot();
    expect(snap.tickCount).toBe(51);
    expect(snap.rngSeed).toBe(123);
    expect(snap.rngCounter).toBeGreaterThan(0);
    expect(snap.recentEvents.length).toBeGreaterThan(0);
    expect(shell.exportPlaytestLog()).toContain('"version": 1');

    // Destroy flushes, detaches lifecycle listeners, cancels rAF, and disposes audio.
    shell.destroy();
    expect(lifecycle.listenerCount()).toBe(0);
    expect(clock.pendingFrameCount()).toBe(0);
    expect(fakeAudio.disposeCalls).toBe(1);
    expect(playtestLog.getEntries().some((e) => e.kind === "session_end")).toBe(true);

    // Stray dispatch after destroy is a no-op and does not mutate state or re-unlock audio.
    const stateBeforeStray = shell.getState();
    const unlocksBeforeStray = fakeAudio.unlockCalls;
    const entriesBeforeStray = playtestLog.getEntries().length;
    const strayRes = shell.dispatch({ type: "Prompt" });
    expect(strayRes).toEqual({ state: stateBeforeStray, events: [] });
    expect(fakeAudio.unlockCalls).toBe(unlocksBeforeStray);
    expect(playtestLog.getEntries().length).toBe(entriesBeforeStray);
  });
});
