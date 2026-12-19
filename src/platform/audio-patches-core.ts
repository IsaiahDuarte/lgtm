/**
 * Core tactile gameplay & UI WebAudio patches (upgraded Tactile Terminal palette).
 * Warm low-passed timbres, gentle harmonics, and subtle deterministic variation for zero fatigue.
 */
import { arpeggio, detune, env, noise, tone, variationUnit, warmNote } from "./audio-synth";
import type { SynthOutput, SynthPatch, WarmNoteOptions } from "./audio-synth";

const SHIP_CHORD_MAJ9 = [523.25, 659.25, 783.99, 1174.66] as const;
const FLOW_CHORD_AMAJ9 = [220, 277.18, 329.63, 415.3, 493.88] as const;
const GOLDEN_CELESTA = [1046.5, 1318.5, 1568, 1975.5, 2093] as const;
const PAGER_PULSE_OFFSETS = [0, 0.26] as const;
export const TIER_THOCK_SEED_BASE = 2_000_000_000;
const TIER_STRIDE = 1_000_000;
const TIER_SPEC = [
  [2400, 0, 0.02, 0, 2.0],
  [1800, 400, 0.03, 2400, 1.8],
  [1100, 220, 0.05, 3000, 1.6],
] as const;
const FLAGSHIP_VOICES = [
  [0, 1, 0],
  [3, 0.68, 0.018],
  [7, 0.52, 0.036],
] as const;

/** Encodes a V7 tier rank (0..4) and variation index into a playKeyClack seed (§5.5). */
export function tierThockSeed(rank: number, variation = 0): number {
  const r = Math.max(0, Math.min(4, Math.trunc(rank)));
  return TIER_THOCK_SEED_BASE + r * TIER_STRIDE + (Math.abs(Math.trunc(variation)) % TIER_STRIDE);
}

/** Decodes a playKeyClack seed into its V7 tier rank (null for legacy seeds) and variation. */
export function decodeTierThockSeed(seed: number): {
  readonly rank: number | null;
  readonly variation: number;
} {
  if (seed < TIER_THOCK_SEED_BASE) return { rank: null, variation: seed };
  const off = seed - TIER_THOCK_SEED_BASE;
  return { rank: Math.min(4, Math.floor(off / TIER_STRIDE)), variation: off % TIER_STRIDE };
}

function playHeavyVoice(
  out: SynthOutput,
  t: number,
  seed: number,
  semi: number,
  scale: number,
  tail: boolean,
): void {
  const pitch = 2 ** (semi / 12);
  const tune = detune(seed, 1, 0.03) * pitch;
  const off = variationUnit(seed, 2);
  noise(out, "bandpass", 700 * tune, env(t, 0.0015, 0.028, 0.14 * scale), { offset: off, q: 1.5 });
  tone(out, "sine", [110 * tune, 62 * pitch], env(t, 0.002, 0.08, 0.22 * scale));
  if (tail)
    noise(out, "lowpass", 520, env(t + 0.008, 0.008, 0.095, 0.045 * scale), { offset: off });
}

function playTierThock(out: SynthOutput, start: number, rank: number, seed: number): void {
  const spec = TIER_SPEC[rank];
  if (spec !== undefined) {
    const [clickHz, bodyHz, decay, lp, q] = spec;
    const tune = detune(seed, 1, 0.03);
    const off = variationUnit(seed, 2);
    noise(out, "bandpass", clickHz * tune, env(start, 0.001, Math.min(0.024, decay), 0.13), {
      offset: off,
      q,
    });
    if (bodyHz > 0)
      tone(out, "triangle", [bodyHz * tune, bodyHz * 0.52], env(start, 0.0015, decay, 0.16), lp);
    return;
  }
  if (rank === 3) {
    playHeavyVoice(out, start, seed, 0, 1, true);
    return;
  }
  for (const [idx, [semi, gain, dt]] of FLAGSHIP_VOICES.entries()) {
    playHeavyVoice(out, start + dt, seed + idx * 7, semi, gain, idx === 0);
  }
}

function playSingleKeyThock(out: SynthOutput, start: number, seed: number, scale: number): void {
  const pitch = variationUnit(seed, 1);
  const body = 310 + pitch * 130;
  const crispHz = 2200 + variationUnit(seed, 2) * 900;
  const decay = 0.024 + variationUnit(seed, 3) * 0.014;
  tone(out, "triangle", [body, body * 0.52], env(start, 0.0015, decay, 0.14 * scale), 1500);
  tone(out, "sine", [145 * detune(seed, 4, 0.08), 82], env(start, 0.001, 0.018, 0.07 * scale));
  noise(out, "bandpass", crispHz, env(start, 0.001, 0.015, 0.13 * scale), {
    offset: pitch,
    q: 1.7,
  });
}

/** Mechanical keycap thock: V7 tier-ranked (0..4) when tier-seeded, else classic warm PBT clack. */
export const playKeyClack: SynthPatch = (ctx, destination, now, seed) => {
  const { rank, variation } = decodeTierThockSeed(seed);
  const out: SynthOutput = { ctx, destination };
  if (rank !== null) {
    playTierThock(out, now, rank, variation);
    return;
  }
  playSingleKeyThock(out, now, seed, 1);
};

/** Hunk stream keystroke: delegates to V7 tier thock when tier-seeded, else ghost-tap PBT cadence. */
export const playHunkStreamClack: SynthPatch = (ctx, destination, now, seed) => {
  const { rank, variation } = decodeTierThockSeed(seed);
  const out: SynthOutput = { ctx, destination };
  if (rank !== null) {
    playTierThock(out, now, rank, variation);
    return;
  }
  playSingleKeyThock(out, now, seed, 0.95);
  const gapSec = 0.036 + variationUnit(seed, 5) * 0.012;
  playSingleKeyThock(out, now + gapSec, seed + 17, 0.56);
};

/** Seeds at or above this base encode a Ship Streak combo step for the playLgtmSnap pitch ladder. */
export const COMBO_LADDER_SEED_BASE = 1_000_000_000;
const COMBO_LADDER_MAX_STEP = 40;
const COMBO_LADDER_SEMITONES = 5;
const COMBO_OVERTONE_MIN_STEP = 20;

/** Encodes a combo step (clamped to 0..40) as a laddered playLgtmSnap seed. */
export function comboSnapSeed(comboStep: number): number {
  const step = Number.isFinite(comboStep) ? Math.trunc(comboStep) : 0;
  return COMBO_LADDER_SEED_BASE + Math.max(0, Math.min(COMBO_LADDER_MAX_STEP, step));
}

/** Pitch ratio for a seed: combo ladder up to +5 semitones at x5, else subtle legacy detune. */
function snapTuning(seed: number): { readonly tune: number; readonly overtone: number } {
  if (seed < COMBO_LADDER_SEED_BASE) return { tune: detune(seed, 1, 0.03), overtone: 0 };
  const step = Math.min(COMBO_LADDER_MAX_STEP, seed - COMBO_LADDER_SEED_BASE);
  const tune = 2 ** (((step / COMBO_LADDER_MAX_STEP) * COMBO_LADDER_SEMITONES) / 12);
  return { tune, overtone: step >= COMBO_OVERTONE_MIN_STEP ? 0.08 : 0 };
}

/** Satisfying rubber-stamp approve latch + warm rising fifth micro-chime, pitch-laddered by combo. */
export const playLgtmSnap: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const { tune, overtone } = snapTuning(seed);
  // Tactile mechanical stamp latch
  tone(out, "triangle", [245 * tune, 115], env(now, 0.002, 0.028, 0.14), 1200);
  noise(out, "bandpass", 2600 * tune, env(now, 0.001, 0.018, 0.11), {
    offset: variationUnit(seed, 2),
    q: 1.5,
  });
  // Warm rising fifth micro-chime (D5 -> A5); quiet octave overtone above x3 combo
  warmNote(out, 587.33 * tune, env(now + 0.006, 0.003, 0.055, 0.085), {
    lowpassHz: 3200,
    ...(overtone > 0 ? { overtoneMultiple: 2, overtoneLevel: overtone } : {}),
  });
  warmNote(out, 880 * tune, env(now + 0.032, 0.003, 0.075, 0.075), {
    type: "sine",
    lowpassHz: 3800,
    overtoneMultiple: 2,
    overtoneLevel: 0.18,
  });
};

/** Chunky weighted ka-thunk stamp followed by a crisp metallic latch click for committing a PR. */
export const playCommitStamp: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const tune = detune(seed, 1, 0.03);
  tone(out, "sine", [158 * tune, 58], env(now, 0.004, 0.16, 0.34));
  tone(out, "triangle", [260 * tune, 110], env(now, 0.003, 0.08, 0.14), 900);
  noise(out, "lowpass", 780, env(now, 0.003, 0.065, 0.18), { offset: variationUnit(seed, 2) });
  const latch = now + 0.058;
  noise(out, "bandpass", 3100, env(latch, 0.001, 0.022, 0.12), { q: 2.1 });
  warmNote(out, 1480 * tune, env(latch, 0.001, 0.035, 0.055), {
    type: "triangle",
    lowpassHz: 4200,
    overtoneMultiple: 1.5,
    overtoneLevel: 0.25,
  });
};

/** Sparkling warm harmonic 2-note bell (C6 -> G6) with subtle octave overtone for bug catches. */
export const playEagleEyeChime: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const tune = detune(seed, 1, 0.024);
  const bellOpts: WarmNoteOptions = {
    type: "sine",
    lowpassHz: 5200,
    overtoneMultiple: 2,
    overtoneLevel: 0.22,
    overtoneDecayScale: 0.42,
  };
  warmNote(out, 1046.5 * tune, env(now, 0.004, 0.3, 0.13), bellOpts);
  warmNote(out, 1568 * tune, env(now + 0.085, 0.004, 0.42, 0.12), bellOpts);
};

/** Clean warm air lift rising into a lush major-9th ship chime when a PR ships to prod. */
export const playDeployWhoosh: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  noise(out, "bandpass", [280, 2600], env(now, 0.22, 0.38, 0.13), {
    offset: variationUnit(seed, 1),
    q: 0.85,
    sweepFull: true,
  });
  arpeggio(out, SHIP_CHORD_MAJ9, {
    start: now + 0.22,
    stepSec: 0.05,
    attack: 0.012,
    decay: 0.42,
    peak: 0.065,
    seed,
    type: "triangle",
    lowpassHz: 3600,
    overtoneMultiple: 2,
    overtoneLevel: 0.16,
  });
};

/** Gentle soft muted wooden/rubber double-bonk when CI bounces a PR (never a harsh buzzer). */
export const playPrBounce: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const tune = detune(seed, 1, 0.03);
  tone(out, "triangle", [340 * tune, 195], env(now, 0.004, 0.14, 0.16), 950);
  noise(out, "bandpass", 920, env(now, 0.002, 0.025, 0.07), { q: 1.6 });
  const second = now + 0.105;
  tone(out, "triangle", [265 * tune, 150], env(second, 0.004, 0.16, 0.13), 850);
  noise(out, "bandpass", 760, env(second, 0.002, 0.025, 0.05), { q: 1.6 });
};

/** Distinctive urgent-yet-soft PagerBell double-pulse (clear alert, zero ear-piercing siren). */
export const playIncidentPage: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const tune = detune(seed, 1, 0.02);
  const pulseOpts: WarmNoteOptions = {
    type: "triangle",
    lowpassHz: 2500,
    overtoneMultiple: 2,
    overtoneLevel: 0.14,
  };
  PAGER_PULSE_OFFSETS.forEach((offset) => {
    warmNote(out, 784 * tune, env(now + offset, 0.008, 0.095, 0.1), pulseOpts);
    warmNote(out, 987.77 * tune, env(now + offset + 0.09, 0.008, 0.11, 0.095), pulseOpts);
  });
};

/** Lush warm lo-fi A-major9 pad swell with gentle airy shimmer for Flow State activation. */
export const playFlowSwell: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  FLOW_CHORD_AMAJ9.forEach((freq, index) => {
    const start = now + index * 0.035;
    tone(out, "triangle", freq * detune(seed, index, 0.018), env(start, 0.52, 1.05, 0.048), 1600);
    tone(out, "sine", freq * detune(seed, index + 8, 0.012), env(start, 0.58, 1.1, 0.04));
  });
  noise(out, "highpass", 4200, env(now + 0.12, 0.42, 0.75, 0.018), {
    offset: variationUnit(seed, 9),
    q: 0.7,
  });
};

/** Bright celesta-like rising arpeggio with gentle felt-hammer sparkle for Golden Prompt. */
export const playGoldenChime: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  arpeggio(out, GOLDEN_CELESTA, {
    start: now,
    stepSec: 0.062,
    attack: 0.004,
    decay: 0.34,
    peak: 0.085,
    seed,
    type: "sine",
    lowpassHz: 6000,
    overtoneMultiple: 2,
    overtoneLevel: 0.24,
    overtoneDecayScale: 0.38,
  });
  noise(out, "highpass", 5200, env(now, 0.03, 0.24, 0.025), { offset: variationUnit(seed, 6) });
};

/** Crisp tactile register click + warm harmonic double-pop (snappy under hold-to-buy bursts). */
export const playUpgradeBuy: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const tune = detune(seed, 1, 0.03);
  noise(out, "bandpass", 2400 * tune, env(now, 0.001, 0.016, 0.09), { q: 1.8 });
  tone(out, "triangle", [420 * tune, 240], env(now, 0.002, 0.025, 0.07), 1400);
  warmNote(out, 659.25 * tune, env(now + 0.004, 0.003, 0.075, 0.09), {
    type: "triangle",
    lowpassHz: 3400,
  });
  warmNote(out, 987.77 * tune, env(now + 0.052, 0.003, 0.12, 0.095), {
    type: "triangle",
    lowpassHz: 4000,
    overtoneMultiple: 2,
    overtoneLevel: 0.16,
  });
};

/** Subtle, clean soft mechanical micro-tick for generic UI taps. */
export const playUiTap: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const tune = detune(seed, 1, 0.04);
  tone(out, "sine", [540 * tune, 390 * tune], env(now, 0.0015, 0.024, 0.055));
  noise(out, "bandpass", 2200, env(now, 0.001, 0.009, 0.04), { q: 1.6 });
};
