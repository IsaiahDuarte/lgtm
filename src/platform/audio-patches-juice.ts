/**
 * V6 P0 "juice" WebAudio patches: Ship Streak combo tier-up / break, `10× Engineer` crit ding,
 * One-Shot chord, Ship Jackpot slot reel + coin landing, and the Layoff Blitz sting.
 * Built only from audio-synth helpers so every node starts, ramps to SILENT, and stops cleanly.
 */
import { V6_REEL_DURATION_MS } from "../core/content/v6/tuning-v6";
import { playGoldenChime } from "./audio-patches-core";
import { arpeggio, detune, env, noise, tone, variationUnit, warmNote } from "./audio-synth";
import type { SynthOutput, SynthPatch } from "./audio-synth";

/**
 * Seeds at or above this flag select a cue's alternate variant (primed crit, legendary sticker,
 * cancelled autopilot, job-hop era morph); `seed % V6_ALT_SEED` carries the numeric parameter.
 */
export const V6_ALT_SEED = 1000;

/** Shared 1.2 s reveal duration matching Vibe Check & Ship Jackpot reels. */
export const REEL_DURATION_SEC = V6_REEL_DURATION_MS / 1000;
const REEL_TICK_COUNT = 8;
const REEL_FIRST_GAP_SEC = 0.06;
const REEL_LAST_GAP_SEC = 0.23;
const REEL_TICK_HZ = [880, 990] as const;

const COMBO_TIER_NOTES = [
  [1046.5, 1318.51],
  [1318.51, 1567.98, 1975.53],
  [1567.98, 1975.53, 2349.32],
] as const;
const ONE_SHOT_MAJ9 = [523.25, 659.25, 783.99, 987.77, 1174.66] as const;
const COIN_CASCADE = [2093, 2637.02, 2349.32, 2793.83, 2637.02, 3135.96] as const;
const BLITZ_STAB = [293.66, 440, 587.33, 739.99] as const;
const BLITZ_PULSES = [0.56, 0.68, 0.8] as const;
const CRIT_BELL_HZ = 1567.98;
const CRIT_PARTIAL_RATIO = 2.76;
const PERFECT_FIFTH = 2 ** (7 / 12);

/** True when the seed requests a cue's alternate variant. */
export function isAltSeed(seed: number): boolean {
  return Number.isFinite(seed) && seed >= V6_ALT_SEED;
}

/** Numeric cue parameter (tier, level, count, multiplier) carried in the low part of a seed. */
export function seedValue(seed: number): number {
  return Number.isFinite(seed) ? Math.max(0, Math.trunc(seed) % V6_ALT_SEED) : 0;
}

/** Routes a sub-patch through a static gain node (e.g. 0.5 = -6 dB layered tail). */
export function scaledOut(out: SynthOutput, scale: number): SynthOutput {
  const gain = out.ctx.createGain();
  gain.gain.value = scale;
  gain.connect(out.destination);
  return { ctx: out.ctx, destination: gain };
}

/** Decelerating slot-reel tick offsets (60 → 230 ms gaps) shared with the jackpot reel visuals. */
export const JACKPOT_REEL_TICK_OFFSETS_SEC: readonly number[] = Array.from(
  { length: REEL_TICK_COUNT },
  (_, index) => {
    let offset = 0;
    for (let gap = 0; gap < index; gap += 1) {
      const t = gap / (REEL_TICK_COUNT - 2);
      offset += REEL_FIRST_GAP_SEC + (REEL_LAST_GAP_SEC - REEL_FIRST_GAP_SEC) * t;
    }
    return offset;
  },
);

/** Rising triangle arpeggio per combo tier (seed = tier 1..8); top tiers add a 6 kHz shimmer. */
export const playComboTierUp: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const tier = Math.max(1, seedValue(seed));
  const band = Number(tier >= 3) + Number(tier >= 5);
  arpeggio(out, COMBO_TIER_NOTES[band] ?? COMBO_TIER_NOTES[0], {
    start: now,
    stepSec: 0.06,
    attack: 0.004,
    decay: 0.16,
    peak: 0.075,
    seed,
    type: "triangle",
    lowpassHz: 5200,
    overtoneMultiple: 2,
    overtoneLevel: 0.14,
  });
  if (band < 2) return;
  noise(out, "bandpass", 6000, env(now + 0.08, 0.03, 0.18, 0.03), { q: 1.4 });
};

/** Soft descending detuned square thunk (220 → 110 Hz) plus a short noise tick on combo break. */
export const playComboBreak: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  for (const cents of [-0.008, 0.008]) {
    const hz = 220 * (1 + cents);
    tone(out, "square", [hz, hz / 2], env(now, 0.004, 0.18, 0.05), 1200);
  }
  noise(out, "bandpass", 1400, env(now, 0.001, 0.02, 0.06), {
    offset: variationUnit(seed, 3),
    q: 1.8,
  });
};

/** `10× Engineer` bell ding (sine 1568 Hz + ×2.76 partial) over the snap transient; alt = primed. */
export const playCritDing: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const tune = detune(seed, 1, 0.012);
  // Reused playLgtmSnap stamp attack underneath the bell
  tone(out, "triangle", [245, 115], env(now, 0.002, 0.028, 0.12), 1200);
  noise(out, "bandpass", 2600, env(now, 0.001, 0.018, 0.09), { q: 1.5 });
  const primed = isAltSeed(seed);
  const bellAt = primed ? now + 0.055 : now;
  if (primed) {
    warmNote(out, CRIT_BELL_HZ * PERFECT_FIFTH, env(now, 0.002, 0.07, 0.06), {
      type: "sine",
      lowpassHz: 6000,
    });
  }
  tone(out, "sine", CRIT_BELL_HZ * tune, env(bellAt, 0.002, 0.6, 0.11));
  tone(out, "sine", CRIT_BELL_HZ * CRIT_PARTIAL_RATIO * tune, env(bellAt, 0.002, 0.34, 0.022));
};

/** Wide major-9 One-Shot chord: reversed-noise swell, then saw voices brightening 800 → 4 kHz. */
export const playOneShotChord: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  noise(out, "bandpass", [700, 3600], env(now, 0.12, 0.025, 0.06), {
    offset: variationUnit(seed, 2),
    sweepFull: true,
  });
  const hit = now + 0.12;
  ONE_SHOT_MAJ9.forEach((hz, index) => {
    const voiced = hz * detune(seed, index + 1, 0.01);
    tone(out, "sawtooth", voiced, env(hit, 0.008, 0.7, 0.022), 800);
    tone(out, "sawtooth", voiced, env(hit, 0.3, 0.48, 0.016), 4000);
  });
  noise(out, "lowpass", [800, 4000], env(hit, 0.3, 0.4, 0.014), { sweepFull: true });
};

/** Slot-reel roll: 8 alternating 880/990 Hz soft square ticks on the decelerating reel schedule. */
export const playJackpotRoll: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  JACKPOT_REEL_TICK_OFFSETS_SEC.forEach((offset, index) => {
    const at = now + offset;
    const hz = REEL_TICK_HZ[index % REEL_TICK_HZ.length] ?? REEL_TICK_HZ[0];
    tone(out, "square", hz, env(at, 0.002, 0.045, 0.04), 3000);
    noise(out, "bandpass", 3200, env(at, 0.001, 0.012, 0.05), {
      offset: variationUnit(seed, index),
      q: 2,
    });
  });
};

/** Coin cascade (6 high sines, 30 ms spread) + golden chime at -6 dB; ×10 adds a 55 Hz sub boom. */
export const playJackpotLand: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  arpeggio(out, COIN_CASCADE, {
    start: now,
    stepSec: 0.03,
    attack: 0.003,
    decay: 0.26,
    peak: 0.05,
    seed,
    type: "sine",
    lowpassHz: 7000,
  });
  playGoldenChime(ctx, scaledOut(out, 0.5).destination, now + 0.02, seed);
  if (seedValue(seed) < 10) return;
  tone(out, "sine", [62, 55], env(now, 0.006, 0.3, 0.22));
};

/** Layoff Blitz sting: noise riser into a punchy D-major square stab, sub hit, and driving ticks. */
export const playLayoffBlitz: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  noise(out, "bandpass", [500, 4000], env(now, 0.22, 0.04, 0.05), { sweepFull: true });
  const hit = now + 0.24;
  arpeggio(out, BLITZ_STAB, {
    start: hit,
    stepSec: 0.012,
    attack: 0.006,
    decay: 0.32,
    peak: 0.045,
    seed,
    type: "square",
    lowpassHz: 2200,
  });
  tone(out, "sine", [98, 49], env(hit, 0.003, 0.25, 0.2));
  for (const offset of BLITZ_PULSES) {
    noise(out, "bandpass", 2800, env(now + offset, 0.001, 0.03, 0.05), { q: 2 });
  }
};
