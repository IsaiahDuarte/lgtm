/** Optional V6 juice haptics: crit ding, One-Shot, jackpot land, combo break, rewrite smash. */
export type V6HapticPattern = "crit" | "oneShot" | "jackpot" | "comboBreak" | "rewriteSmash";
/** Named tactile feedback intensities matching LGTM interaction beats. */
export type HapticPattern = "tap" | "stamp" | "incident" | V6HapticPattern;

/** Pluggable low-level haptics bridge (browser Vibration API or future Capacitor plugin). */
export interface HapticsBackend {
  trigger(pattern: HapticPattern, fallbackVibration: number | readonly number[]): void;
}

/** Thin haptics adapter respecting the user's preferences.haptics setting. */
export interface Haptics {
  tap(): void;
  stamp(): void;
  incident(): void;
  /** Fires a V6 juice pattern (no-op while the haptics preference is off). */
  pulse(pattern: V6HapticPattern): void;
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
  crit: [12],
  oneShot: [10, 40, 18],
  jackpot: [8, 30, 8, 30, 20],
  comboBreak: [30],
  rewriteSmash: [6],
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
    pulse: (pattern) => {
      fire(pattern);
    },
    setEnabled(nextEnabled: boolean): void {
      enabled = nextEnabled;
    },
    isEnabled: () => enabled,
  };
}
