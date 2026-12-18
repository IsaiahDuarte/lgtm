/**
 * Dedicated WebAudio patches for review feedback, incidents, challenges, promotions, bosses,
 * merge conflicts, Squawk banners, and golden prompt spawns.
 */
import { arpeggio, detune, env, noise, tone, variationUnit, warmNote } from "./audio-synth";
import type { SynthOutput, SynthPatch, WarmNoteOptions } from "./audio-synth";

const INCIDENT_RESOLVED_CHORD = [349.23, 440, 523.25, 783.99] as const;
const CHALLENGE_WIN_CHORD = [523.25, 659.25, 783.99, 1046.5] as const;
const ACT_PROMOTION_FANFARE = [261.63, 392, 493.88, 587.33, 659.25, 783.99] as const;
const GOLDEN_SPAWN_TWINKLE = [1318.5, 1975.5, 2637] as const;
const REVIEW_STEP_BASE_HZ = 520;
const REVIEW_STEP_MAX_INDEX = 12;
const REVIEW_STEP_PITCH_RATIO = 1.045;

/** Crisp rising-pitch mechanical check tick for stepping through reviewed code lines (`1 -> 2 -> 3...`). */
export const playReviewLineChecked: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const rawStep = Number.isFinite(seed) ? Math.trunc(seed) : 1;
  const stepIndex = Math.max(0, Math.min(REVIEW_STEP_MAX_INDEX, rawStep - 1));
  const lift = REVIEW_STEP_PITCH_RATIO ** stepIndex;
  const freq = REVIEW_STEP_BASE_HZ * lift;
  warmNote(out, freq, env(now, 0.002, 0.042, 0.068), {
    type: "triangle",
    lowpassHz: 3800,
    overtoneMultiple: 2,
    overtoneLevel: 0.14,
  });
  noise(out, "bandpass", 2600 * lift, env(now, 0.001, 0.011, 0.048), {
    offset: variationUnit(seed, 3),
    q: 2.3,
  });
};

/** Crisp soft double-check tick for a clean review (lighter than LGTM, positive XP feel). */
export const playReviewClean: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const tune = detune(seed, 1, 0.028);
  const opts: WarmNoteOptions = {
    type: "sine",
    lowpassHz: 4200,
    overtoneMultiple: 2,
    overtoneLevel: 0.14,
  };
  warmNote(out, 783.99 * tune, env(now, 0.003, 0.065, 0.075), opts);
  warmNote(out, 987.77 * tune, env(now + 0.055, 0.003, 0.11, 0.08), opts);
  noise(out, "bandpass", 2800, env(now, 0.001, 0.012, 0.04), { q: 1.9 });
};

/** Gentle muted wooden tok when a tapped review line has no bug (zero harsh buzzer). */
export const playReviewMiss: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const tune = detune(seed, 1, 0.04);
  tone(out, "triangle", [255 * tune, 145], env(now, 0.002, 0.055, 0.13), 780);
  noise(out, "bandpass", 1120 * tune, env(now, 0.001, 0.016, 0.075), {
    offset: variationUnit(seed, 2),
    q: 2.2,
  });
};

/** Relieved warm resolving triad chime (victory exhale!) when an incident is resolved. */
export const playIncidentResolved: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  arpeggio(out, INCIDENT_RESOLVED_CHORD, {
    start: now,
    stepSec: 0.065,
    attack: 0.014,
    decay: 0.48,
    peak: 0.08,
    seed,
    type: "triangle",
    lowpassHz: 3200,
    overtoneMultiple: 2,
    overtoneLevel: 0.15,
  });
};

/** Crisp inquisitive 2-note coworker DM ping when a timed challenge starts. */
export const playChallengeStarted: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const tune = detune(seed, 1, 0.025);
  const opts: WarmNoteOptions = {
    type: "triangle",
    lowpassHz: 3600,
    overtoneMultiple: 2,
    overtoneLevel: 0.18,
  };
  warmNote(out, 587.33 * tune, env(now, 0.004, 0.12, 0.09), opts);
  warmNote(out, 880 * tune, env(now + 0.078, 0.004, 0.2, 0.095), opts);
};

/** Celebratory bright rising triad + octave chime when a challenge is completed. */
export const playChallengeCompleted: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  arpeggio(out, CHALLENGE_WIN_CHORD, {
    start: now,
    stepSec: 0.06,
    attack: 0.006,
    decay: 0.36,
    peak: 0.085,
    seed,
    type: "triangle",
    lowpassHz: 4600,
    overtoneMultiple: 2,
    overtoneLevel: 0.2,
    overtoneDecayScale: 0.45,
  });
};

/** Soft descending muted two-note sigh when a challenge expires (empathetic, never grating). */
export const playChallengeFailed: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const tune = detune(seed, 1, 0.024);
  tone(out, "triangle", [329.63 * tune, 315 * tune], env(now, 0.01, 0.16, 0.095), 1150);
  tone(out, "triangle", [261.63 * tune, 240 * tune], env(now + 0.125, 0.012, 0.26, 0.09), 950);
};

/** Warm celebratory ascending fanfare chord for career / Act promotion moments. */
export const playActPromoted: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  arpeggio(out, ACT_PROMOTION_FANFARE, {
    start: now,
    stepSec: 0.075,
    attack: 0.018,
    decay: 0.72,
    peak: 0.075,
    seed,
    type: "triangle",
    lowpassHz: 3800,
    overtoneMultiple: 2,
    overtoneLevel: 0.18,
  });
  noise(out, "highpass", 4600, env(now + 0.2, 0.08, 0.4, 0.022), {
    offset: variationUnit(seed, 4),
  });
};

/** Low dramatic tactile synth hit + rising tension pulse for Boss encounters (distinct from pager). */
export const playBossStarted: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const tune = detune(seed, 1, 0.02);
  tone(out, "sine", [118 * tune, 48], env(now, 0.006, 0.34, 0.3));
  noise(out, "lowpass", 620, env(now, 0.005, 0.12, 0.14), { offset: variationUnit(seed, 3) });
  tone(out, "sawtooth", 146.83 * tune, env(now + 0.05, 0.06, 0.32, 0.065), 680);
  tone(out, "triangle", [220 * tune, 293.66 * tune], env(now + 0.14, 0.18, 0.28, 0.085), 1100);
};

/** Crisp 2-tone glitchy branch-clash snap when a Merge Conflict triggers. */
export const playMergeConflict: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const tune = detune(seed, 1, 0.03);
  tone(out, "triangle", [466.16 * tune, 392 * tune], env(now, 0.002, 0.075, 0.11), 1900);
  tone(out, "triangle", [510 * tune, 370 * tune], env(now + 0.026, 0.002, 0.095, 0.1), 1750);
  noise(out, "bandpass", 2900, env(now + 0.015, 0.001, 0.024, 0.1), {
    offset: variationUnit(seed, 5),
    q: 2.6,
  });
};

/** Satisfying upward zip-merge chime when a Merge Conflict is cleanly resolved. */
export const playMergeResolved: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const tune = detune(seed, 1, 0.025);
  noise(out, "bandpass", [650, 2500], env(now, 0.02, 0.075, 0.09), {
    offset: variationUnit(seed, 2),
    q: 1.6,
    sweepFull: true,
  });
  warmNote(out, 587.33 * tune, env(now + 0.045, 0.004, 0.14, 0.09), {
    type: "sine",
    lowpassHz: 4200,
    overtoneMultiple: 2,
    overtoneLevel: 0.18,
  });
  warmNote(out, 880 * tune, env(now + 0.095, 0.004, 0.24, 0.095), {
    type: "sine",
    lowpassHz: 4600,
    overtoneMultiple: 2,
    overtoneLevel: 0.2,
  });
};

/** Soft bubbly Squawk bloop pop for visible chat banners (cozy, distinct from urgent pager). */
export const playSquawkBloop: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const tune = detune(seed, 1, 0.035);
  tone(out, "sine", [420 * tune, 720 * tune], env(now, 0.006, 0.055, 0.085));
  tone(out, "sine", [880 * tune, 940 * tune], env(now + 0.038, 0.004, 0.055, 0.055));
};

/** Gentle delicate twinkling sparkle cue when a Golden Prompt spawns (softer than activation). */
export const playGoldenSpawned: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  arpeggio(out, GOLDEN_SPAWN_TWINKLE, {
    start: now,
    stepSec: 0.075,
    attack: 0.006,
    decay: 0.24,
    peak: 0.052,
    seed,
    type: "sine",
    lowpassHz: 5400,
  });
};
