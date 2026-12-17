import { describe, expect, it } from "vitest";
import type { DomainEvent } from "../core/events";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { arr, dollars, seconds, users } from "../core/units";
import { createFakeClock } from "../platform/clock";
import { createHaptics } from "../platform/haptics";
import type { HapticPattern } from "../platform/haptics";
import { createPlaytestLog } from "../platform/playtest-log";
import { createMemoryStorage, createStorageAdapter } from "../platform/storage";
import type { StorageLike } from "../platform/storage";
import { createGameShell } from "./game-loop";
import type { CorruptSaveNotice, ShellAudioEngine, StorageErrorNotice } from "./game-loop";
import type { OfflineCatchUpSummary } from "./offline";
import { dispatchEventEffects } from "./shell-effects";

function createStubAudio(): ShellAudioEngine {
  let volumes = { keyboardVolume: 0.7, sfxVolume: 0.8 };
  let muted = false;
  return {
    unlock: () => true,
    setVolumes(next) {
      volumes = { ...next };
    },
    getVolumes: () => ({ ...volumes }),
    setMuted(next) {
      muted = next;
    },
    isMuted: () => muted,
    dispose() {
      // No-op stub.
    },
  };
}

function createSavedRevenueState(seed: number): GameState {
  const base = createInitialState(seed);
  return {
    ...base,
    product: {
      users: users(150),
      arr: arr(36_000),
      dollarsPerSec: dollars(10),
    },
  };
}

describe("createGameShell boot recovery, offline catch-up, slots, and preferences", () => {
  it("surfaces corrupt saves via callback and never silently overwrites the slot on autosave", () => {
    const clock = createFakeClock(5_000_000, 0);
    const mem = createMemoryStorage();
    const corruptPayload = "{not-valid-save-json";
    mem.setItem("lgtm:save:slot-1", corruptPayload);
    const storage = createStorageAdapter({ storage: mem, nowMs: () => clock.nowMs() });

    const notices: CorruptSaveNotice[] = [];
    const shell = createGameShell({
      clock,
      storage,
      audioEngine: createStubAudio(),
      lifecycleTarget: null,
      autosaveIntervalMs: 1_000,
      onCorruptSave: (notice) => {
        notices.push(notice);
      },
    });

    expect(notices).toHaveLength(1);
    expect(notices[0]?.kind).toBe("corrupt_save");
    expect(notices[0]?.slot).toBe(1);
    expect(notices[0]?.backupKey).toBe("lgtm:backup:slot-1:5000000");
    expect(mem.getItem("lgtm:backup:slot-1:5000000")).toBe(corruptPayload);
    expect(shell.getCorruptSaveNotice()).toEqual(notices[0]);

    // Ticking and dispatching commands while corrupt-locked must NOT wipe the corrupt slot.
    for (let i = 0; i < 30; i += 1) clock.stepFrame(100);
    shell.dispatch({ type: "Prompt" });
    shell.flushSave();
    for (let i = 0; i < 20; i += 1) clock.stepFrame(100);
    expect(shell.getDebugSnapshot().dirty).toBe(false);
    expect(mem.getItem("lgtm:save:slot-1")).toBe(corruptPayload);

    shell.destroy();
    expect(mem.getItem("lgtm:save:slot-1")).toBe(corruptPayload);
  });

  it("backs off periodic autosave retries to autosaveIntervalMs when storage writes fail", () => {
    const clock = createFakeClock(1_000_000, 0);
    let writeAttempts = 0;
    const failingBackend: StorageLike = {
      getItem: () => null,
      setItem: () => {
        writeAttempts += 1;
        const quotaErr = new Error("Storage quota exceeded");
        quotaErr.name = "QuotaExceededError";
        throw quotaErr;
      },
      removeItem: () => {
        // No-op.
      },
    };
    const storage = createStorageAdapter({ storage: failingBackend, nowMs: () => clock.nowMs() });
    const errors: StorageErrorNotice[] = [];

    const shell = createGameShell({
      clock,
      storage,
      audioEngine: createStubAudio(),
      lifecycleTarget: null,
      autosaveIntervalMs: 5_000,
      onStorageError: (notice) => {
        errors.push(notice);
      },
    });

    // Simulate 11 seconds at ~60 Hz (660 frames of ~16.67 ms) -> at most 2 autosave attempts.
    for (let i = 0; i < 660; i += 1) {
      clock.stepFrame(16.67);
    }
    expect(writeAttempts).toBe(2);
    expect(errors).toHaveLength(2);
    expect(errors[0]?.error.kind).toBe("quota_exceeded");
    expect(shell.getDebugSnapshot().dirty).toBe(true);
    shell.destroy();
  });

  it("applies offline catch-up on boot when savedAt is more than 30 s old", () => {
    const bootTimeMs = 10_000_000;
    const twoHoursEarlierMs = bootTimeMs - 2 * 3600 * 1000;
    const clock = createFakeClock(bootTimeMs, 0);
    const mem = createMemoryStorage();
    const storage = createStorageAdapter({ storage: mem, nowMs: () => clock.nowMs() });

    const writeRes = storage.writeSlot(1, createSavedRevenueState(88), twoHoursEarlierMs);
    expect(writeRes.ok).toBe(true);

    const summaries: OfflineCatchUpSummary[] = [];
    const shell = createGameShell({
      clock,
      storage,
      audioEngine: createStubAudio(),
      lifecycleTarget: null,
      onOfflineCatchUp: (summary) => {
        summaries.push(summary);
      },
    });

    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.cappedSec).toBe(2 * 3600);
    expect(summaries[0]?.dollarsEarned).toBeGreaterThan(0);
    expect(shell.getOfflineSummary()).toEqual(summaries[0]);
    expect(shell.getState().currencies.dollars).toBeGreaterThan(0);
    expect(shell.getState().clock.elapsedSec).toBeGreaterThan(seconds(3500));

    shell.destroy();
  });

  it("supports switching slots, resetting slots, export/import, listSlots, and preference updates", () => {
    const clock = createFakeClock(1_000_000, 0);
    const storage = createStorageAdapter({
      storage: createMemoryStorage(),
      nowMs: () => clock.nowMs(),
    });
    const haptics = createHaptics({ enabled: true });
    const audioEngine = createStubAudio();

    const shell = createGameShell({
      clock,
      storage,
      haptics,
      audioEngine,
      lifecycleTarget: null,
      defaultSeed: 10,
    });

    shell.dispatch({ type: "Prompt" });
    shell.dispatch({ type: "DismissTip", tipId: "tip_slot1" });
    const exportedSlot1 = shell.exportActiveSlot();

    // Switch to slot 2: flushes slot 1, persists activeSlot=2, loads fresh slot 2.
    const switched = shell.switchSlot(2);
    expect(switched.ok).toBe(true);
    expect(shell.getActiveSlot()).toBe(2);
    expect(shell.getPreferences().activeSlot).toBe(2);
    expect(shell.getState().tutorial.dismissedTips).toEqual([]);

    // Import slot 1 JSON into slot 2 and verify state restoration.
    const badImport = shell.importIntoActiveSlot("{broken");
    expect(badImport.ok).toBe(false);
    const imported = shell.importIntoActiveSlot(exportedSlot1);
    expect(imported.ok).toBe(true);
    expect(shell.getState().tutorial.dismissedTips).toContain("tip_slot1");

    // Reset slot 2 with explicit seed 999.
    const reset = shell.resetSlot(2, 999);
    expect(reset.ok).toBe(true);
    expect(shell.getState().rng.seed).toBe(999);
    expect(shell.getState().tutorial.dismissedTips).toEqual([]);

    // List slots reports slots 1 & 2 ok, slot 3 empty.
    const slots = shell.listSlots();
    expect(slots.map((item) => item.status)).toEqual(["ok", "ok", "empty"]);

    // Update preferences syncs haptics and audio volumes and persists.
    const updatedPrefs = shell.updatePreferences({
      haptics: false,
      keyboardVolume: 0.25,
      sfxVolume: 0.5,
      theme: "light",
    });
    expect(updatedPrefs.ok).toBe(true);
    expect(haptics.isEnabled()).toBe(false);
    expect(audioEngine.getVolumes()).toEqual({ keyboardVolume: 0.25, sfxVolume: 0.5 });
    expect(storage.readPreferences().theme).toBe("light");

    // Switch back to slot 1 and verify slot 1 persisted state is intact.
    const backTo1 = shell.switchSlot(1);
    expect(backTo1.ok).toBe(true);
    expect(shell.getState().tutorial.dismissedTips).toContain("tip_slot1");
    shell.destroy();
  });

  it("triggers incident haptics on IncidentTriggered and catches throwing sound dispatchers", () => {
    const patterns: HapticPattern[] = [];
    const haptics = createHaptics({
      enabled: true,
      backend: {
        trigger(pattern) {
          patterns.push(pattern);
        },
      },
    });
    const state = createInitialState(1);
    const incidentEvent: DomainEvent = {
      type: "IncidentTriggered",
      incidentId: "inc_1",
      bugType: "stub",
      severity: "major",
      errorCode: "ERR_NOT_IMPLEMENTED",
    };

    expect(() => {
      dispatchEventEffects([incidentEvent], state, {
        haptics,
        playtestLog: createPlaytestLog(),
        soundDispatcher: () => {
          throw new Error("WebAudio synth error");
        },
        audioUnlocked: true,
        nowMs: 1_000,
      });
    }).not.toThrow();
    expect(patterns).toEqual(["incident"]);
  });
});
