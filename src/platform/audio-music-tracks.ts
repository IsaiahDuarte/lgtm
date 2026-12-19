/**
 * All 5 approved procedural 8-bar evolving ambient tracks ported faithfully from the
 * V4.1 preview studio, with background-tab lookahead clamping to prevent overdue note bursts.
 */
import {
  midiToHz,
  playFeltPianoNote,
  playMarimbaNote,
  playPadVoice,
  playRhodesNote,
  playSoftBrush,
  playSoftKick,
  playWarmSub,
} from "./audio-music-synth";
import type { MusicTrackId, MusicTrackRuntime, MusicTrackStopper } from "./audio-music-types";
import { SILENT, variationUnit } from "./audio-synth";

interface RootedChord {
  readonly root: number;
  readonly notes: readonly number[];
}

interface SchedulerCfg {
  readonly stepSec: number;
  readonly lookaheadSec: number;
  readonly intervalMs: number;
  readonly runImmediately?: boolean;
}

const TERMINAL_CHORDS: readonly RootedChord[] = [
  { root: 41, notes: [53, 57, 60, 64, 67] },
  { root: 40, notes: [52, 55, 59, 62, 69] },
  { root: 38, notes: [50, 53, 57, 60, 64] },
  { root: 36, notes: [48, 52, 55, 59, 62] },
  { root: 46, notes: [53, 58, 62, 64, 69] },
  { root: 45, notes: [52, 55, 59, 60, 64] },
  { root: 43, notes: [50, 53, 57, 58, 62] },
  { root: 36, notes: [50, 53, 57, 58, 64] },
];

const FELT_CHORDS: readonly (readonly number[])[] = [
  [48, 55, 59, 64, 67, 71],
  [48, 54, 57, 62, 66, 69],
  [52, 59, 62, 66, 67, 74],
  [43, 55, 59, 62, 66, 71],
  [41, 53, 57, 60, 64, 71],
  [40, 52, 55, 59, 62, 67],
  [38, 50, 57, 60, 64, 69],
  [43, 50, 57, 59, 64, 67],
];

const FELT_PATTERNS: readonly (readonly number[])[] = [
  [0, 2, 3, -1, 4, 2, 5, -1],
  [0, 1, 4, 3, -1, 2, 4, 5],
  [0, 3, 2, 4, 5, -1, 3, 2],
  [0, 2, 4, -1, 3, 5, 4, -1],
];

const AMBIENT_CHORDS: readonly (readonly number[])[] = [
  [38, 50, 57, 61, 64, 66],
  [35, 47, 54, 57, 61, 66],
  [43, 50, 55, 59, 62, 66],
  [45, 52, 57, 61, 64, 66],
  [42, 49, 54, 57, 59, 64],
  [40, 47, 55, 59, 62, 66],
  [43, 50, 54, 59, 61, 66],
  [45, 52, 57, 59, 64, 69],
];

const GROOVE_CHORDS: readonly RootedChord[] = [
  { root: 45, notes: [57, 60, 64, 67, 71] },
  { root: 41, notes: [57, 60, 64, 67, 69] },
  { root: 36, notes: [55, 60, 62, 64, 67] },
  { root: 43, notes: [55, 59, 62, 64, 67] },
  { root: 38, notes: [53, 57, 60, 64, 69] },
  { root: 40, notes: [55, 59, 62, 64, 67] },
  { root: 41, notes: [53, 57, 60, 64, 67] },
  { root: 43, notes: [55, 57, 60, 62, 69] },
];

const GROOVE_MARIMBA_HITS: readonly number[] = [0, 3, 6, 8, 11, 14];

const SWARM_CHORDS: readonly RootedChord[] = [
  { root: 36, notes: [55, 58, 62, 63, 67] },
  { root: 44, notes: [55, 58, 60, 63, 67] },
  { root: 39, notes: [55, 58, 62, 63, 70] },
  { root: 46, notes: [55, 58, 62, 65, 67] },
  { root: 41, notes: [55, 56, 60, 63, 67] },
  { root: 36, notes: [55, 58, 62, 63, 67] },
  { root: 44, notes: [56, 60, 63, 67, 70] },
  { root: 43, notes: [55, 58, 60, 62, 67] },
];

/** Lookahead scheduler clamping `nextTime = Math.max(nextTime, ctx.currentTime)` per tick. */
function startStepScheduler(
  runtime: MusicTrackRuntime,
  cfg: SchedulerCfg,
  onStep: (step: number, time: number) => void,
): MusicTrackStopper {
  let step = 0;
  let nextTime = runtime.ctx.currentTime + 0.05;
  const tick = (): void => {
    if (runtime.isPaused()) return;
    const now = runtime.ctx.currentTime;
    nextTime = Math.max(nextTime, now);
    while (nextTime < now + cfg.lookaheadSec) {
      onStep(step, nextTime);
      step += 1;
      nextTime += cfg.stepSec;
    }
  };
  if (cfg.runImmediately) tick();
  return runtime.timers.setInterval(tick, cfg.intervalMs);
}

const VINYL_AIR_GAIN = 0.015;

function startVinylAir(runtime: MusicTrackRuntime): MusicTrackStopper {
  const { ctx, dest, buffers } = runtime;
  const now = ctx.currentTime;
  const vinyl = ctx.createBufferSource();
  vinyl.buffer = buffers.vinylNoise;
  vinyl.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 1200;
  filter.Q.value = 0.5;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(VINYL_AIR_GAIN, now + 0.08);
  vinyl.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  vinyl.start(now);
  return () => {
    try {
      const stopAt = ctx.currentTime;
      gain.gain.setTargetAtTime(SILENT, stopAt, 0.03);
      vinyl.stop(stopAt + 0.25);
    } catch {
      // Ignore already-stopped vinyl source.
    }
  };
}

/** Track 1: Late-Night Terminal (74 BPM warm Lo-Fi Rhodes + whisper vinyl air). */
function startTerminalTrack(runtime: MusicTrackRuntime): MusicTrackStopper {
  const stepSec = 60 / 74 / 4;
  const noise = runtime.buffers.whiteNoise;
  const stopVinyl = startVinylAir(runtime);
  const cfg: SchedulerCfg = { stepSec, lookaheadSec: 0.24, intervalMs: 60 };
  const stopLoop = startStepScheduler(runtime, cfg, (step, nextTime) => {
    const bar = Math.floor(step / 16) % TERMINAL_CHORDS.length;
    const s = step % 16;
    const chord = TERMINAL_CHORDS[bar];
    if (!chord) return;
    const t = nextTime + (s % 2 === 1 ? stepSec * 0.16 : 0);
    if (s === 0) {
      chord.notes.forEach((m, i) => {
        playRhodesNote(runtime, [midiToHz(m), t + i * 0.022, stepSec * 14.5, 0.056], 1550);
      });
      playWarmSub(runtime, [midiToHz(chord.root), t, stepSec * 10, 0.19], "sine", 260);
      playSoftKick(runtime, t, 0.22);
    }
    if (s === 8)
      playWarmSub(runtime, [midiToHz(chord.root + 7), t, stepSec * 6, 0.12], "sine", 240);
    if (s === 10) playSoftKick(runtime, t, 0.14);
    if (s === 4 || s === 12)
      playSoftBrush(runtime, noise, t, { amp: 0.036, freq: 1500, dur: 0.095 });
    if (s % 2 === 0) {
      playSoftBrush(runtime, noise, t, { amp: s % 4 === 2 ? 0.018 : 0.01, freq: 3200, dur: 0.035 });
    }
    const top = chord.notes[chord.notes.length - 1];
    if (s === 11 && bar % 2 === 1 && top !== undefined) {
      playRhodesNote(runtime, [midiToHz(top + 2), t, stepSec * 4.5, 0.036], 1300);
    }
  });
  return () => {
    stopLoop();
    stopVinyl();
  };
}

/** Track 2: Felt Keys & Coffee (68 BPM cozy minimal felt-piano arpeggios). */
function startFeltTrack(runtime: MusicTrackRuntime): MusicTrackStopper {
  const stepSec = 60 / 68 / 2;
  const noise = runtime.buffers.whiteNoise;
  const cfg: SchedulerCfg = { stepSec, lookaheadSec: 0.28, intervalMs: 70 };
  return startStepScheduler(runtime, cfg, (step, nextTime) => {
    const bar = Math.floor(step / 8) % FELT_CHORDS.length;
    const s = step % 8;
    const chord = FELT_CHORDS[bar];
    const pat = FELT_PATTERNS[(bar + Math.floor(step / 64)) % FELT_PATTERNS.length];
    if (!chord || !pat) return;
    if (s === 0 && chord[0] !== undefined) {
      playFeltPianoNote(runtime, noise, [midiToHz(chord[0]), nextTime, stepSec * 7.5, 0.13]);
    }
    const idx = pat[s];
    const midi = idx !== undefined && idx >= 0 ? chord[idx] : undefined;
    if (midi === undefined) return;
    const t = Math.max(runtime.ctx.currentTime, nextTime + (variationUnit(step, 9) - 0.5) * 0.018);
    const vel = 0.072 + variationUnit(step, 3) * 0.028;
    playFeltPianoNote(runtime, noise, [midiToHz(midi), t, stepSec * 5.2, vel]);
  });
}

/** Track 3: Deep Focus Tape (beatless slow-evolving 8-bar analog pad crossfade). */
function startAmbientTrack(runtime: MusicTrackRuntime): MusicTrackStopper {
  const chordSec = 4.6;
  const cfg: SchedulerCfg = {
    stepSec: chordSec,
    lookaheadSec: 1.5,
    intervalMs: 300,
    runImmediately: true,
  };
  return startStepScheduler(runtime, cfg, (step, nextTime) => {
    const chord = AMBIENT_CHORDS[step % AMBIENT_CHORDS.length];
    if (!chord) return;
    chord.forEach((m, i) => {
      const amp = i === 0 ? 0.085 : 0.044;
      const cutoff = i === 0 ? 340 : 880 + i * 90;
      playPadVoice(runtime, [midiToHz(m), nextTime + i * 0.08, chordSec * 1.48, amp], cutoff);
    });
  });
}

/** Track 4: Ship It Groove (92 BPM wooden marimba polyrhythm + round sub-bass). */
function startGrooveTrack(runtime: MusicTrackRuntime): MusicTrackStopper {
  const stepSec = 60 / 92 / 4;
  const noise = runtime.buffers.whiteNoise;
  const cfg: SchedulerCfg = { stepSec, lookaheadSec: 0.22, intervalMs: 55 };
  return startStepScheduler(runtime, cfg, (step, nextTime) => {
    const bar = Math.floor(step / 16) % GROOVE_CHORDS.length;
    const s = step % 16;
    const chord = GROOVE_CHORDS[bar];
    if (!chord) return;
    if (s === 0) {
      playWarmSub(runtime, [midiToHz(chord.root), nextTime, stepSec * 7.5, 0.21], "sine", 290);
      playSoftKick(runtime, nextTime, 0.16);
    }
    if (s === 8)
      playWarmSub(runtime, [midiToHz(chord.root), nextTime, stepSec * 5.5, 0.16], "sine", 260);
    if (s === 14) {
      playWarmSub(runtime, [midiToHz(chord.root + 7), nextTime, stepSec * 2.2, 0.11], "sine", 240);
    }
    const hitIdx = GROOVE_MARIMBA_HITS.indexOf(s);
    const midi = hitIdx !== -1 ? chord.notes[(hitIdx + bar * 2) % chord.notes.length] : undefined;
    if (midi !== undefined) {
      const vel = s === 0 || s === 8 ? 0.09 : 0.058 + variationUnit(step, 5) * 0.022;
      playMarimbaNote(runtime, midiToHz(midi), nextTime, vel);
    }
    if (s % 4 === 2) playSoftBrush(runtime, noise, nextTime, { amp: 0.02, freq: 2900, dur: 0.032 });
    if (s === 12) playSoftBrush(runtime, noise, nextTime, { amp: 0.028, freq: 1750, dur: 0.06 });
  });
}

/** Track 5: Act 3 Swarm Pulse (102 BPM rolling low-passed bass + airy pad bed). */
function startSwarmTrack(runtime: MusicTrackRuntime): MusicTrackStopper {
  const stepSec = 60 / 102 / 2;
  const noise = runtime.buffers.whiteNoise;
  const cfg: SchedulerCfg = { stepSec, lookaheadSec: 0.22, intervalMs: 55 };
  return startStepScheduler(runtime, cfg, (step, nextTime) => {
    const bar = Math.floor(step / 8) % SWARM_CHORDS.length;
    const s = step % 8;
    const chord = SWARM_CHORDS[bar];
    if (!chord) return;
    if (s === 0) {
      chord.notes.forEach((m, i) => {
        playPadVoice(runtime, [midiToHz(m), nextTime + i * 0.03, stepSec * 9.5, 0.036], 1350);
      });
    }
    const bassFreq = midiToHz(chord.root + (s % 2 === 1 ? 12 : 0));
    const bassAmp = s % 2 === 0 ? 0.14 : 0.085;
    playWarmSub(
      runtime,
      [bassFreq, nextTime, stepSec * 0.92, bassAmp],
      "sawtooth",
      520 + (s % 4) * 55,
    );
    if (s === 0 || s === 4) playSoftKick(runtime, nextTime, 0.17);
    if (s === 2 || s === 6)
      playSoftBrush(runtime, noise, nextTime, { amp: 0.026, freq: 2300, dur: 0.055 });
    if (s === 5 && bar % 2 === 0 && chord.notes[4] !== undefined) {
      playRhodesNote(runtime, [midiToHz(chord.notes[4]), nextTime, stepSec * 3.2, 0.035], 1900);
    }
  });
}

/** Registry mapping each canonical MusicTrackId to its procedural scheduler starter. */
export const MUSIC_TRACK_STARTERS: Readonly<
  Record<MusicTrackId, (runtime: MusicTrackRuntime) => MusicTrackStopper>
> = {
  terminal: startTerminalTrack,
  felt: startFeltTrack,
  ambient: startAmbientTrack,
  groove: startGrooveTrack,
  swarm: startSwarmTrack,
};
