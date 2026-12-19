/**
 * V6 P1/P2 WebAudio patches: Vibe Check, quirks, Viral Surges, prompt stances, Rewrite, stickers,
 * era morphs, Autopilot, Benchmark, offline summary, and the finale converge. Warm filtered
 * triangles / sines / soft squares only; celebratory surge cues stay strictly major.
 */
import { V6_REEL_DURATION_MS } from "../core/content/v6/tuning-v6";
import { playGoldenChime, playUiTap } from "./audio-patches-core";
import { playChallengeCompleted } from "./audio-patches-events";
import { isAltSeed, scaledOut, seedValue } from "./audio-patches-juice";
import { arpeggio, detune, env, noise, tone, variationUnit, warmNote } from "./audio-synth";
import type { SynthOutput, SynthPatch, WarmNoteOptions } from "./audio-synth";

const C_MAJOR_TRIAD = [523.25, 659.25, 783.99] as const;
const SURGE_FANFARE = [392, 440, 523.25, 587.33] as const;
const SURGE_LEVEL_HZ = [660, 880, 1100] as const;
const STANCE_PITCH = [0.9, 1, 1.25, 1.5] as const;
const REWRITE_ARP = [261.63, 329.63, 392, 523.25, 659.25, 783.99, 1046.5] as const;
const C_MAJOR_PAD = [261.63, 329.63, 392, 523.25] as const;
const BENCH_BLIPS = [523.25, 659.25, 783.99, 1046.5] as const;
const GLASS_CLUSTER = [2793.83, 3627.1, 4307.4] as const;
const WELCOME_NOTES = [392, 523.25, 659.25] as const;
const AUTOPILOT_TAIL = [783.99, 987.77, 1174.66] as const;
const ERA_LAYER_LOWPASS = [300, 900, 2200, 5000] as const;
const DRUMROLL_SEC = V6_REEL_DURATION_MS / 1000;
const ERA_FULL_SEC = 5;
const ERA_JOB_HOP_SEC = 2.4;

/** Arpeggio shape tuple: [stepSec, attack, decay, peak]. */
type StabShape = readonly [number, number, number, number];

function stab(
  out: SynthOutput,
  notes: readonly number[],
  [at, seed]: readonly [number, number],
  [stepSec, attack, decay, peak]: StabShape,
  voice: WarmNoteOptions = {},
): void {
  const options = { type: "triangle", lowpassHz: 3600, ...voice } as const;
  arpeggio(out, notes, { start: at, seed, stepSec, attack, decay, peak, ...options });
}

/** Snare roll: band-passed noise bursts accelerating 18 → 40 Hz over 1.2 s with a crescendo. */
export const playVibeDrumroll: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  let t = 0;
  let hit = 0;
  while (t < DRUMROLL_SEC) {
    const progress = t / DRUMROLL_SEC;
    noise(out, "bandpass", 1900, env(now + t, 0.002, 0.022, 0.025 + 0.06 * progress), {
      offset: variationUnit(seed, hit),
      q: 0.8,
    });
    t += 1 / (18 + 22 * progress);
    hit += 1;
  }
};

/** Vibe Check win: bright C-major triad stab with a golden chime tail. */
export const playVibeWin: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const bright = { overtoneMultiple: 2, overtoneLevel: 0.15 } as const;
  stab(out, C_MAJOR_TRIAD, [now, seed], [0, 0.006, 0.3, 0.06], bright);
  playGoldenChime(ctx, scaledOut(out, 0.6).destination, now + 0.12, seed);
};

/** Vibe Check warn: muted triangle "wah-wah", a minor third stepping down. */
export const playVibeWarn: SynthPatch = (ctx, destination, now) => {
  const out: SynthOutput = { ctx, destination };
  tone(out, "triangle", [329.63, 311.13], env(now, 0.04, 0.17, 0.09), 900);
  tone(out, "triangle", [277.18, 261.63], env(now + 0.22, 0.04, 0.19, 0.08), 800);
};

/** Vibe Check fire: a short record scratch (noise bandpass sweep 3 kHz → 600 Hz in 150 ms). */
export const playVibeFire: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  noise(out, "bandpass", [3000, 600], env(now, 0.01, 0.14, 0.1), {
    offset: variationUnit(seed, 1),
    q: 2.4,
    sweepFull: true,
  });
};

/** Test Necromancer bounty: organ-ish A3 + E4 soft squares (lowpass 900 Hz) with a coin tick. */
export const playNecromancerBounty: SynthPatch = (ctx, destination, now) => {
  const out: SynthOutput = { ctx, destination };
  tone(out, "square", 220, env(now, 0.02, 0.3, 0.05), 900);
  tone(out, "square", 329.63, env(now, 0.02, 0.3, 0.04), 900);
  tone(out, "sine", 2200, env(now + 0.2, 0.002, 0.08, 0.05));
  noise(out, "bandpass", 3400, env(now + 0.2, 0.001, 0.015, 0.05), { q: 2 });
};

/** Wandering agent went viral: a sine slide-whistle up 600 → 1400 Hz over 300 ms. */
export const playWanderViral: SynthPatch = (ctx, destination, now) => {
  tone({ ctx, destination }, "sine", [600, 1400], env(now, 0.03, 0.27, 0.07));
};

/** Crit primed: rising noise shimmer 2 → 8 kHz plus a sine ping. */
export const playCritPrimed: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  noise(out, "bandpass", [2000, 8000], env(now, 0.18, 0.07, 0.04), {
    offset: variationUnit(seed, 1),
    q: 1.6,
    sweepFull: true,
  });
  warmNote(out, 1760, env(now + 0.2, 0.002, 0.18, 0.06), { type: "sine", lowpassHz: 6000 });
};

/** Merge Lord: brass-like C fifth stack (saw, lowpass 2.4 kHz, 40 ms attack) plus a timpani drop. */
export const playMergeLord: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const brass = { type: "sawtooth", lowpassHz: 2400 } as const;
  stab(out, [261.63, 392, 523.25], [now, seed], [0, 0.04, 0.62, 0.035], brass);
  tone(out, "sine", [90, 58], env(now, 0.004, 0.45, 0.22));
};

/** Viral Surge: G-major pentatonic fanfare up to G5 (square + triangle) over a crowd-noise swell. */
export const playSurgeFanfare: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  noise(out, "lowpass", 1500, env(now, 0.3, 0.3, 0.035), { offset: variationUnit(seed, 2) });
  const notes = [...SURGE_FANFARE, 783.99];
  notes.forEach((hz, index) => {
    const at = now + index * 0.11;
    const decay = index === notes.length - 1 ? 0.42 : 0.12;
    tone(out, "square", hz * detune(seed, index, 0.01), env(at, 0.006, decay, 0.03), 2000);
    warmNote(out, hz, env(at, 0.006, decay, 0.05), { lowpassHz: 3600 });
  });
};

/** Surge autoscale: a power-up blip rising per level (seed 1/2/3 = 660/880/1100 Hz). */
export const playSurgeAutoscale: SynthPatch = (ctx, destination, now, seed) => {
  const level = Math.min(SURGE_LEVEL_HZ.length, Math.max(1, seedValue(seed)));
  const hz = SURGE_LEVEL_HZ[level - 1] ?? SURGE_LEVEL_HZ[0];
  tone({ ctx, destination }, "triangle", [hz * 0.8, hz], env(now, 0.004, 0.11, 0.08), 4200);
};

/** Product Hunt surge: challenge-complete fanfare plus a cash-register "ka-ching". */
export const playProductHunt: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  playChallengeCompleted(ctx, destination, now, seed);
  const ching = now + 0.36;
  noise(out, "bandpass", 3500, env(ching, 0.001, 0.02, 0.07), { q: 2.2 });
  tone(out, "sine", 2200, env(ching + 0.01, 0.002, 0.08, 0.06));
  tone(out, "sine", 2200, env(ching + 0.08, 0.002, 0.22, 0.06));
};

/** Prompt stance switch: UI micro-tick pitched per stance (seed 0..3 = careful/standard/ultra/yolo). */
export const playStanceSwitch: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const pitch = STANCE_PITCH[Math.min(STANCE_PITCH.length - 1, seedValue(seed))] ?? 1;
  tone(out, "sine", [540 * pitch, 390 * pitch], env(now, 0.0015, 0.024, 0.055));
  noise(out, "bandpass", 2200 * pitch, env(now, 0.001, 0.009, 0.04), { q: 1.6 });
};

/** Rewrite ready: low pulse plus a rising filtered saw charge 110 → 220 Hz over 600 ms. */
export const playRewriteReady: SynthPatch = (ctx, destination, now) => {
  const out: SynthOutput = { ctx, destination };
  tone(out, "sine", 82.41, env(now, 0.01, 0.3, 0.16));
  tone(out, "sawtooth", [110, 220], env(now, 0.45, 0.15, 0.04), 1200);
};

/** Rewrite block smash: lowpassed noise crunch + dropping square; +1 semitone per smashed block. */
export const playRewriteSmash: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const lift = 2 ** (Math.min(24, seedValue(seed)) / 12);
  noise(out, "lowpass", 1800, env(now, 0.002, 0.1, 0.12), { offset: variationUnit(seed, 1) });
  tone(out, "square", [180 * lift, 60 * lift], env(now, 0.002, 0.09, 0.05), 1400);
};

/** Rewrite complete: square power-up arpeggio C4 → C6 then a sustained warm C-major pad. */
export const playRewriteComplete: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const square = { type: "square", lowpassHz: 2600 } as const;
  stab(out, REWRITE_ARP, [now, seed], [0.045, 0.006, 0.12, 0.035], square);
  stab(out, C_MAJOR_PAD, [now + 0.32, seed], [0, 0.08, 0.45, 0.04], { lowpassHz: 2400 });
};

/** Sticker drop "peel + slap": noise peel sweep, muted thump, sparkle ping; alt = legendary chime. */
export const playStickerDrop: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  noise(out, "bandpass", [6000, 1500], env(now, 0.01, 0.11, 0.05), { q: 1.2, sweepFull: true });
  tone(out, "sine", [140, 110], env(now + 0.12, 0.002, 0.06, 0.2));
  warmNote(out, 2600, env(now + 0.14, 0.002, 0.16, 0.05), { type: "sine", lowpassHz: 7000 });
  if (!isAltSeed(seed)) return;
  playGoldenChime(ctx, destination, now + 0.18, seed);
};

/** Era morph swell: detuned saws whose filter "opens" 300 Hz → 5 kHz, sub fade-in, major hit. */
export const playEraMorphSwell: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  const length = isAltSeed(seed) ? ERA_JOB_HOP_SEC : ERA_FULL_SEC;
  const hitAt = now + length * 0.76;
  ERA_LAYER_LOWPASS.forEach((lowpass, index) => {
    const start = now + (index * length) / 6;
    const rise = hitAt - start;
    for (const spread of [0.994, 1.006]) {
      tone(out, "sawtooth", 130.81 * spread, env(start, rise, 0.5, 0.012), lowpass);
    }
  });
  tone(out, "sine", 65.41, env(now, length * 0.7, length * 0.3, 0.09));
  noise(out, "lowpass", [300, 5000], env(now, length * 0.74, 0.4, 0.012), { sweepFull: true });
  stab(out, C_MAJOR_PAD, [hitAt, seed], [0, 0.006, length * 0.22, 0.055]);
};

/** Autopilot engage: jet spool-up (noise bandpass sweep 400 Hz → 3 kHz over 1 s) + confirm 2-tone. */
export const playAutopilotEngage: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  noise(out, "bandpass", [400, 3000], env(now, 0.75, 0.25, 0.05), {
    offset: variationUnit(seed, 1),
    sweepFull: true,
  });
  warmNote(out, 659.25, env(now + 0.8, 0.004, 0.1, 0.07), { type: "sine" });
  warmNote(out, 987.77, env(now + 0.9, 0.004, 0.14, 0.07), { type: "sine" });
};

/** Autopilot ship tick: a short cash blip replacing the deploy whoosh while autopilot runs. */
export const playAutopilotTick: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  tone(out, "triangle", 1760 * detune(seed, 1, 0.02), env(now, 0.002, 0.05, 0.05), 5000);
  noise(out, "bandpass", 3600, env(now, 0.001, 0.012, 0.04), { q: 2 });
};

/** Autopilot end: brilliant = challenge fanfare + 3-note tail; alt (cancelled) = two UI taps. */
export const playAutopilotEnd: SynthPatch = (ctx, destination, now, seed) => {
  if (isAltSeed(seed)) {
    playUiTap(ctx, destination, now, seed);
    playUiTap(ctx, destination, now + 0.09, seed + 1);
    return;
  }
  playChallengeCompleted(ctx, destination, now, seed);
  stab({ ctx, destination }, AUTOPILOT_TAIL, [now + 0.4, seed], [0.08, 0.006, 0.22, 0.05]);
};

/** Benchmark reveal: 4 staggered ascending blips, then a glass crack on the break-out bar. */
export const playBenchmarkReveal: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  stab(out, BENCH_BLIPS, [now, seed], [0.12, 0.003, 0.08, 0.06]);
  const crack = now + 0.56;
  noise(out, "highpass", 4000, env(crack, 0.001, 0.08, 0.06), { offset: variationUnit(seed, 2) });
  GLASS_CLUSTER.forEach((hz, index) => {
    tone(out, "sine", hz * detune(seed, index, 0.02), env(crack, 0.001, 0.25 - index * 0.05, 0.02));
  });
};

/** Offline summary: a soft, quiet three-note sine welcome. */
export const playOfflineSummary: SynthPatch = (ctx, destination, now, seed) => {
  const soft = { type: "sine" } as const;
  stab({ ctx, destination }, WELCOME_NOTES, [now, seed], [0.12, 0.012, 0.26, 0.03], soft);
};

/** Finale converge: a 2.4 s downward-pitch swell into silence as the lowpass closes 4 kHz → 200 Hz. */
export const playFinaleConverge: SynthPatch = (ctx, destination, now, seed) => {
  const out: SynthOutput = { ctx, destination };
  tone(out, "triangle", [392, 98], env(now, 0.6, 1.8, 0.06), 1600);
  tone(out, "sine", [196, 49], env(now, 0.5, 1.9, 0.08));
  noise(out, "lowpass", [4000, 200], env(now, 0.4, 2, 0.03), {
    offset: variationUnit(seed, 3),
    sweepFull: true,
  });
};
