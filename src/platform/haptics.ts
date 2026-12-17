/** Named tactile feedback intensities matching LGTM interaction beats. */
export type HapticPattern = "tap" | "stamp" | "incident";

/** Pluggable low-level haptics bridge (browser Vibration API or future Capacitor plugin). */
export interface HapticsBackend {
  trigger(pattern: HapticPattern, fallbackVibration: number | readonly number[]): void;
}

/** Thin haptics adapter respecting the user's preferences.haptics setting. */
export interface Haptics {
  tap(): void;
  stamp(): void;
  incident(): void;
  setEnabled(enabled: boolean): void;
  isEnabled(): boolean;
}

/** Options for creating a Haptics adapter. */
export interface HapticsOptions {
  readonly enabled?: boolean;
  readonly backend?: HapticsBackend;
}

const VIBRATION_PATTERNS: Readonly<Record<HapticPattern, number | readonly number[]>> = {
  tap: 10,
  stamp: [18, 24, 32],
  incident: [60, 40, 60, 40, 90],
};

function createNavigatorVibrateBackend(): HapticsBackend {
  return {
    trigger(_pattern, fallbackVibration): void {
      try {
        if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
        const payload =
          typeof fallbackVibration === "number" ? fallbackVibration : [...fallbackVibration];
        navigator.vibrate(payload);
      } catch {
        // Ignore blocked or unsupported vibration calls on restricted browsers.
      }
    },
  };
}

/** Creates a Haptics adapter that gracefully degrades to no-op when unsupported. */
export function createHaptics(options: HapticsOptions = {}): Haptics {
  let enabled = options.enabled ?? true;
  const backend = options.backend ?? createNavigatorVibrateBackend();

  function fire(pattern: HapticPattern): void {
    if (!enabled) return;
    try {
      backend.trigger(pattern, VIBRATION_PATTERNS[pattern]);
    } catch {
      // Haptics failures must never disrupt gameplay.
    }
  }

  return {
    tap: () => {
      fire("tap");
    },
    stamp: () => {
      fire("stamp");
    },
    incident: () => {
      fire("incident");
    },
    setEnabled(nextEnabled: boolean): void {
      enabled = nextEnabled;
    },
    isEnabled: () => enabled,
  };
}
