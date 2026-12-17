import { describe, expect, it } from "vitest";
import { createHaptics } from "./haptics";
import type { HapticPattern, HapticsBackend } from "./haptics";

describe("platform haptics adapter", () => {
  it("dispatches tap, stamp, and incident patterns when enabled and skips when disabled", () => {
    const calls: { pattern: HapticPattern; vibration: number | readonly number[] }[] = [];
    const backend: HapticsBackend = {
      trigger(pattern, fallbackVibration) {
        calls.push({ pattern, vibration: fallbackVibration });
      },
    };
    const haptics = createHaptics({ enabled: true, backend });

    expect(haptics.isEnabled()).toBe(true);
    haptics.tap();
    haptics.stamp();
    haptics.incident();
    expect(calls.map((c) => c.pattern)).toEqual(["tap", "stamp", "incident"]);

    haptics.setEnabled(false);
    expect(haptics.isEnabled()).toBe(false);
    haptics.tap();
    haptics.stamp();
    haptics.incident();
    expect(calls).toHaveLength(3);
  });

  it("degrades to a safe no-op when navigator.vibrate is absent or backend throws", () => {
    const defaultHaptics = createHaptics();
    expect(() => {
      defaultHaptics.tap();
      defaultHaptics.stamp();
      defaultHaptics.incident();
    }).not.toThrow();

    const throwingBackend: HapticsBackend = {
      trigger() {
        throw new Error("vibration blocked");
      },
    };
    const resilient = createHaptics({ enabled: true, backend: throwingBackend });
    expect(() => {
      resilient.incident();
    }).not.toThrow();
  });
});
