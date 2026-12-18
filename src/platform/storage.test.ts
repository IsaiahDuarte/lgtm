import { describe, expect, it } from "vitest";
import { createInitialState } from "../core/state";
import { dollars } from "../core/units";
import {
  createMemoryStorage,
  createStorageAdapter,
  DEFAULT_DEVICE_PREFERENCES,
  exportSlotJson,
  normalizePreferences,
} from "./storage";
import type { StorageLike } from "./storage";

describe("platform storage adapter save slots", () => {
  it("writes, reads, lists, and deletes across all 3 save slots", () => {
    const memory = createMemoryStorage();
    const adapter = createStorageAdapter({ storage: memory, nowMs: () => 5000 });
    const base = createInitialState(101);
    const progressed = {
      ...base,
      currencies: { ...base.currencies, dollars: dollars(420) },
      stats: { ...base.stats, ticketsShipped: 3 },
    };

    expect(adapter.readSlot(1)).toEqual({ ok: true, value: null });
    expect(adapter.writeSlot(1, progressed, 1000)).toEqual({ ok: true, value: undefined });
    expect(adapter.writeSlot(3, base, 2000)).toEqual({ ok: true, value: undefined });

    const loaded = adapter.readSlot(1);
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.value?.savedAt).toBe(1000);
      expect(loaded.value?.state).toEqual(progressed);
    }

    const listed = adapter.listSlots();
    expect(listed).toEqual([
      {
        slot: 1,
        status: "ok",
        summary: {
          savedAt: 1000,
          act: 1,
          careerLevel: "junior",
          dollars: dollars(420),
          ticketsShipped: 3,
        },
      },
      { slot: 2, status: "empty" },
      {
        slot: 3,
        status: "ok",
        summary: {
          savedAt: 2000,
          act: 1,
          careerLevel: "junior",
          dollars: dollars(0),
          ticketsShipped: 0,
        },
      },
    ]);

    expect(adapter.deleteSlot(1)).toEqual({ ok: true, value: undefined });
    expect(adapter.readSlot(1)).toEqual({ ok: true, value: null });
  });

  it("preserves corrupt slot raw data under a backup key without overwriting the slot", () => {
    const memory = createMemoryStorage();
    const corruptRaw = "{corrupt json!!!";
    memory.setItem("lgtm:save:slot-2", corruptRaw);
    const adapter = createStorageAdapter({ storage: memory, nowMs: () => 99999 });

    const result = adapter.readSlot(2);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("corrupt_save");
      if (result.error.kind === "corrupt_save") {
        expect(result.error.backupKey).toBe("lgtm:backup:slot-2:99999");
        expect(result.error.parseError.kind).toBe("invalid_json");
      }
    }

    expect(memory.getItem("lgtm:backup:slot-2:99999")).toBe(corruptRaw);
    expect(memory.getItem("lgtm:save:slot-2")).toBe(corruptRaw);

    const listed = adapter.listSlots();
    expect(listed[1]?.status).toBe("corrupt");
  });

  it("exports and imports slot JSON, rejecting invalid imports without clobbering existing data", () => {
    const memory = createMemoryStorage();
    const adapter = createStorageAdapter({ storage: memory });
    const original = createInitialState(7);
    const imported = createInitialState(88);

    adapter.writeSlot(1, original, 100);
    const badImport = adapter.importSlotJson(1, '{"version": 999, "savedAt": 1, "state": {}}');
    expect(badImport.ok).toBe(false);
    const stillOriginal = adapter.readSlot(1);
    expect(stillOriginal.ok && stillOriginal.value?.state).toEqual(original);

    const exported = exportSlotJson(imported, 4500);
    const goodImport = adapter.importSlotJson(1, exported);
    expect(goodImport.ok).toBe(true);
    const reloaded = adapter.readSlot(1);
    expect(reloaded.ok && reloaded.value?.state).toEqual(imported);
    expect(reloaded.ok && reloaded.value?.savedAt).toBe(4500);
  });

  it("degrades gracefully when storage throws QuotaExceededError, SecurityError, or is unavailable", () => {
    const quotaError = new Error("Storage full");
    quotaError.name = "QuotaExceededError";
    const securityError = new Error("Blocked");
    securityError.name = "SecurityError";

    const failingQuota: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw quotaError;
      },
      removeItem: () => {
        throw securityError;
      },
    };
    const adapter = createStorageAdapter({ storage: failingQuota });
    const writeRes = adapter.writeSlot(1, createInitialState(1), 10);
    expect(writeRes.ok).toBe(false);
    if (!writeRes.ok) expect(writeRes.error.kind).toBe("quota_exceeded");

    const delRes = adapter.deleteSlot(1);
    expect(delRes.ok).toBe(false);
    if (!delRes.ok) expect(delRes.error.kind).toBe("security_error");

    const unavailable = createStorageAdapter({ storage: null });
    const readRes = unavailable.readSlot(1);
    expect(readRes.ok).toBe(false);
    if (!readRes.ok) expect(readRes.error.kind).toBe("storage_unavailable");
    expect(unavailable.listSlots().every((item) => item.status === "unreadable")).toBe(true);
    expect(unavailable.readPreferences()).toEqual(DEFAULT_DEVICE_PREFERENCES);
  });
});

describe("device preferences persistence and clamping", () => {
  it("persists, validates, and clamps DevicePreferences independently of GameState", () => {
    const memory = createMemoryStorage();
    const adapter = createStorageAdapter({ storage: memory });

    expect(adapter.readPreferences()).toEqual(DEFAULT_DEVICE_PREFERENCES);

    const written = adapter.writePreferences({
      theme: "light",
      textScale: "large",
      reducedMotion: true,
      uncensoredChat: true,
      keyboardVolume: 1.5,
      sfxVolume: -0.2,
      musicVolume: 1.4,
      musicTrack: "felt",
      haptics: false,
      keyboardShortcuts: false,
      activeSlot: 3,
    });
    expect(written.ok).toBe(true);
    if (written.ok) {
      expect(written.value.keyboardVolume).toBe(1);
      expect(written.value.sfxVolume).toBe(0);
      expect(written.value.musicVolume).toBe(1);
      expect(written.value.musicTrack).toBe("felt");
    }

    expect(adapter.readPreferences()).toEqual({
      theme: "light",
      textScale: "large",
      reducedMotion: true,
      uncensoredChat: true,
      keyboardVolume: 1,
      sfxVolume: 0,
      musicVolume: 1,
      musicTrack: "felt",
      haptics: false,
      keyboardShortcuts: false,
      activeSlot: 3,
    });

    // Backward compatibility: legacy lgtm:prefs:v1 without musicVolume / musicTrack defaults cleanly.
    memory.setItem(
      "lgtm:prefs:v1",
      JSON.stringify({
        theme: "light",
        textScale: "normal",
        reducedMotion: false,
        uncensoredChat: true,
        keyboardVolume: 0.5,
        sfxVolume: 0.6,
        haptics: true,
        keyboardShortcuts: false,
        activeSlot: 2,
      }),
    );
    expect(adapter.readPreferences()).toEqual({
      ...DEFAULT_DEVICE_PREFERENCES,
      theme: "light",
      uncensoredChat: true,
      keyboardVolume: 0.5,
      sfxVolume: 0.6,
      keyboardShortcuts: false,
      activeSlot: 2,
      musicVolume: 0.45,
      musicTrack: "auto",
    });

    memory.setItem("lgtm:prefs:v1", "not json");
    expect(adapter.readPreferences()).toEqual(DEFAULT_DEVICE_PREFERENCES);

    expect(
      normalizePreferences({
        theme: "neon",
        textScale: "huge",
        keyboardVolume: Number.NaN,
        sfxVolume: "loud",
        musicVolume: Number.NaN,
        musicTrack: "invalid-track",
        activeSlot: 9,
      }),
    ).toEqual(DEFAULT_DEVICE_PREFERENCES);
  });
});
