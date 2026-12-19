/**
 * Warm procedural music synthesis voices, velvet room reverb impulse, vinyl/noise buffers,
 * and dynamic game-state mix bus ported faithfully from the approved V4.1 studio preview.
 */
import { MUSIC_MOOD_MIX } from "./audio-music-types";
import type {
  BrushOpts,
  MusicAudioContext,
  MusicAudioNode,
  MusicBiquadFilterNode,
  MusicGainNode,
  MusicMixBus,
  MusicMixSettings,
  MusicNoiseBuffers,
  MusicNote,
  MusicOscillatorNode,
  MusicVoiceOut,
} from "./audio-music-types";
import { SILENT, variationUnit } from "./audio-synth";

/** Master music bus scaling so the bed sits comfortably beneath Tactile Terminal SFX. */
export const MUSIC_BUS_GAIN_SCALE = 0.72;
const MIN_ATTACK_SEC = 0.003;
const ZERO_TAIL_SEC = 0.015;

/** Converts a MIDI note number (69 = A4) into frequency in Hz. */
export const midiToHz = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

function wire(...nodes: readonly MusicAudioNode[]): void {
  for (let i = 0; i < nodes.length - 1; i += 1) {
    if (nodes[i + 1]) nodes[i]?.connect(nodes[i + 1]);
  }
}

function makeOsc(ctx: MusicAudioContext, type: OscillatorType, freq: number, start: number) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  return osc;
}

function makeFilter(ctx: MusicAudioContext, type: BiquadFilterType, freq: number, q?: number) {
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  if (q !== undefined) filter.Q.value = q;
  return filter;
}

function makeEnv(
  ctx: MusicAudioContext,
  shape: readonly [number, number, number, number],
  mid?: readonly [number, number],
): MusicGainNode {
  const [start, attack, peak, dur] = shape;
  const safeDur = Math.max(dur, MIN_ATTACK_SEC * 2);
  const safeAttack = Math.min(Math.max(attack, MIN_ATTACK_SEC), safeDur * 0.5);
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(Math.max(peak, SILENT * 2), start + safeAttack);
  if (mid && mid[1] > safeAttack && mid[1] < safeDur) {
    gain.gain.exponentialRampToValueAtTime(Math.max(mid[0], SILENT * 2), start + mid[1]);
  }
  gain.gain.exponentialRampToValueAtTime(SILENT, start + safeDur);
  gain.gain.linearRampToValueAtTime(0, start + safeDur + ZERO_TAIL_SEC);
  return gain;
}

function makeDecay(ctx: MusicAudioContext, amp: number, start: number, end: number): MusicGainNode {
  return makeEnv(ctx, [start, MIN_ATTACK_SEC, amp, Math.max(MIN_ATTACK_SEC * 2, end - start)]);
}

function runOscs(oscs: readonly MusicOscillatorNode[], start: number, stopAt: number): void {
  for (const osc of oscs) {
    osc.start(start);
    osc.stop(stopAt);
  }
}

/** Synthesizes a stereo velvet room reverb impulse response deterministically. */
export function createReverbImpulse(
  ctx: MusicAudioContext,
  durationSec = 2.4,
  decay = 2.8,
): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch += 1) {
    const data = impulse.getChannelData(ch);
    let prev = 0;
    for (let i = 0; i < length; i += 1) {
      prev = prev * 0.72 + (variationUnit(i + ch * 100_003, 13 + ch) * 2 - 1) * 0.28;
      data[i] = prev * Math.pow(1 - i / length, decay);
    }
  }
  return impulse;
}

/** Synthesizes a 4-second seamlessly looping, click-free silky pink-noise air bed. */
export function createVinylNoiseBuffer(ctx: MusicAudioContext): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * 4));
  const buf = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buf.getChannelData(0);
  const fade = Math.min(Math.floor(length / 4), Math.max(1, Math.floor(ctx.sampleRate * 0.05)));
  let pink = 0;
  const nextPink = (idx: number): number => {
    pink = pink * 0.97 + (variationUnit(idx, 41) * 2 - 1) * 0.03;
    return pink * 0.55;
  };
  for (let i = 0; i < length; i += 1) data[i] = nextPink(i);
  for (let k = 0; k < fade; k += 1) {
    data[k] = (data[k] ?? 0) * (k / fade) + nextPink(length + k) * (1 - k / fade);
  }
  return buf;
}

/** Builds deterministic white and vinyl noise buffers for a MusicAudioContext. */
export function createMusicNoiseBuffers(ctx: MusicAudioContext): MusicNoiseBuffers {
  const length = Math.max(1, Math.floor(ctx.sampleRate));
  const whiteNoise = ctx.createBuffer(1, length, ctx.sampleRate);
  const samples = whiteNoise.getChannelData(0);
  for (let i = 0; i < length; i += 1) samples[i] = variationUnit(i, 7) * 2 - 1;
  return { whiteNoise, vinylNoise: createVinylNoiseBuffer(ctx) };
}

function configureMasterChain(ctx: MusicAudioContext): unknown {
  if (typeof ctx.createDynamicsCompressor !== "function") return ctx.destination;
  try {
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -10;
    lim.knee.value = 18;
    lim.ratio.value = 6;
    lim.attack.value = 0.003;
    lim.release.value = 0.14;
    lim.connect(ctx.destination);
    const warmth = makeFilter(ctx, "highshelf", 10_500);
    warmth.gain.value = -3.5;
    warmth.connect(lim);
    return warmth;
  } catch {
    return ctx.destination;
  }
}

function connectVelvetReverb(
  ctx: MusicAudioContext,
  filter: MusicBiquadFilterNode,
  gain: MusicGainNode,
): void {
  if (typeof ctx.createConvolver !== "function") return;
  try {
    const convolver = ctx.createConvolver();
    convolver.buffer = createReverbImpulse(ctx);
    const send = ctx.createGain();
    send.gain.value = 0.34;
    wire(filter, send, convolver, makeFilter(ctx, "lowpass", 2400), gain);
  } catch {
    // Run dry if the platform lacks ConvolverNode support.
  }
}

/** Constructs the dynamic LPF + reverb + high-shelf + soft-limiter music bus. */
export function createMusicMixBus(ctx: MusicAudioContext, mix: MusicMixSettings): MusicMixBus {
  const preset = MUSIC_MOOD_MIX[mix.mood];
  const stateFilter = makeFilter(ctx, "lowpass", preset.lpfHz, 0.65);
  const stateGain = ctx.createGain();
  stateGain.gain.value = preset.gain;
  const musicBus = ctx.createGain();
  musicBus.gain.value = mix.muted ? 0 : mix.volume * MUSIC_BUS_GAIN_SCALE;
  wire(stateFilter, stateGain, musicBus);
  connectVelvetReverb(ctx, stateFilter, stateGain);
  musicBus.connect(configureMasterChain(ctx));
  return { stateFilter, stateGain, musicBus, buffers: createMusicNoiseBuffers(ctx) };
}

/** Smoothly updates the live mix bus filter cutoff, mood gain, and volume. */
export function applyMusicMixState(
  bus: MusicMixBus,
  ctx: MusicAudioContext,
  mix: MusicMixSettings,
): void {
  const preset = MUSIC_MOOD_MIX[mix.mood];
  const now = ctx.currentTime;
  bus.stateFilter.frequency.setTargetAtTime(preset.lpfHz, now, 0.22);
  bus.stateGain.gain.setTargetAtTime(preset.gain, now, 0.18);
  bus.musicBus.gain.setTargetAtTime(mix.muted ? 0 : mix.volume * MUSIC_BUS_GAIN_SCALE, now, 0.05);
}

/** Warm electric Rhodes note with gentle 2nd-harmonic tine shimmer. */
export function playRhodesNote(out: MusicVoiceOut, note: MusicNote, bright = 1600): void {
  const [freq, start, dur, amp] = note;
  const osc1 = makeOsc(out.ctx, "sine", freq, start);
  const osc2 = makeOsc(out.ctx, "triangle", freq * 2, start);
  const filter = makeFilter(out.ctx, "lowpass", bright, 0.6);
  filter.frequency.setValueAtTime(bright, start);
  filter.frequency.exponentialRampToValueAtTime(Math.max(420, bright * 0.42), start + dur);
  const env = makeEnv(out.ctx, [start, 0.014, amp, dur], [amp * 0.35, dur * 0.65]);
  wire(osc1, filter, env, out.dest);
  wire(osc2, makeDecay(out.ctx, amp * 0.24, start, start + Math.min(0.45, dur * 0.4)), filter);
  runOscs([osc1, osc2], start, start + dur + 0.06);
}

/** Soft muted felt-piano note with sub warmth and subtle hammer felt transient. */
export function playFeltPianoNote(out: MusicVoiceOut, noise: AudioBuffer, note: MusicNote): void {
  const [freq, start, dur, amp] = note;
  const osc1 = makeOsc(out.ctx, "triangle", freq, start);
  const osc2 = makeOsc(out.ctx, "sine", freq * 0.5, start);
  const sub = out.ctx.createGain();
  sub.gain.value = 0.16;
  const filter = makeFilter(out.ctx, "lowpass", 1450, 0.55);
  filter.frequency.setValueAtTime(1450, start);
  filter.frequency.exponentialRampToValueAtTime(480, start + dur);
  wire(osc1, filter, makeEnv(out.ctx, [start, 0.018, amp, dur]), out.dest);
  wire(osc2, sub, filter);
  runOscs([osc1, osc2], start, start + dur + 0.08);
  const hammer: BrushOpts = { amp: amp * 0.12, freq: 950, dur: 0.025, q: 1.2, attack: 0.005 };
  playSoftBrush(out, noise, start, hammer);
}

/** Slow-evolving detuned analog pad voice for beatless ambient & Swarm beds. */
export function playPadVoice(out: MusicVoiceOut, note: MusicNote, cutoff = 950): void {
  const [freq, start, dur, amp] = note;
  const oscA = makeOsc(out.ctx, "triangle", freq * 0.997, start);
  const oscB = makeOsc(out.ctx, "sine", freq * 1.003, start);
  const filter = makeFilter(out.ctx, "lowpass", cutoff * 0.65, 0.7);
  filter.frequency.setValueAtTime(cutoff * 0.65, start);
  filter.frequency.linearRampToValueAtTime(cutoff, start + dur * 0.45);
  filter.frequency.linearRampToValueAtTime(cutoff * 0.6, start + dur);
  const gain = out.ctx.createGain();
  gain.gain.value = 0;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(Math.max(amp, SILENT * 2), start + dur * 0.36);
  gain.gain.linearRampToValueAtTime(Math.max(amp * 0.85, SILENT * 2), start + dur * 0.72);
  gain.gain.exponentialRampToValueAtTime(SILENT, start + dur);
  gain.gain.linearRampToValueAtTime(0, start + dur + ZERO_TAIL_SEC);
  wire(oscA, filter, gain, out.dest);
  oscB.connect(filter);
  runOscs([oscA, oscB], start, start + dur + 0.1);
}

/** Warm wooden marimba note with fast 3.98x overtone strike. */
export function playMarimbaNote(
  out: MusicVoiceOut,
  freq: number,
  start: number,
  amp: number,
): void {
  const osc = makeOsc(out.ctx, "sine", freq, start);
  const overtone = makeOsc(out.ctx, "sine", freq * 3.98, start);
  const filter = makeFilter(out.ctx, "lowpass", 2100);
  wire(osc, filter, makeEnv(out.ctx, [start, 0.005, amp, 0.42]), out.dest);
  wire(overtone, makeDecay(out.ctx, amp * 0.22, start, start + 0.045), filter);
  runOscs([osc], start, start + 0.47);
  runOscs([overtone], start, start + 0.08);
}

/** Pillowy muted low-passed kick pulse. */
export function playSoftKick(out: MusicVoiceOut, start: number, amp = 0.22): void {
  const osc = makeOsc(out.ctx, "sine", 108, start);
  osc.frequency.exponentialRampToValueAtTime(44, start + 0.12);
  const env = makeEnv(out.ctx, [start, 0.006, amp, 0.19]);
  wire(osc, makeFilter(out.ctx, "lowpass", 220), env, out.dest);
  runOscs([osc], start, start + 0.24);
}

/** Gentle band-passed noise brush / shaker / felt hammer hit. */
export function playSoftBrush(
  out: MusicVoiceOut,
  noise: AudioBuffer,
  start: number,
  opts: BrushOpts = {},
): void {
  const dur = opts.dur ?? 0.085;
  const src = out.ctx.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const filter = makeFilter(out.ctx, "bandpass", opts.freq ?? 1750, opts.q ?? 0.9);
  const env = makeEnv(out.ctx, [start, opts.attack ?? 0.004, opts.amp ?? 0.045, dur]);
  wire(src, filter, env, out.dest);
  src.start(start, variationUnit(Math.floor(start * 1000), 11) * 0.5);
  src.stop(start + dur + 0.04);
}

/** Warm low-passed sub or rolling bass voice. */
export function playWarmSub(
  out: MusicVoiceOut,
  note: MusicNote,
  type: OscillatorType = "sine",
  lpf = 360,
): void {
  const [freq, start, dur, amp] = note;
  const osc = makeOsc(out.ctx, type, freq, start);
  const filter = makeFilter(out.ctx, "lowpass", lpf, 0.7);
  filter.frequency.setValueAtTime(lpf, start);
  const env = makeEnv(out.ctx, [start, 0.015, amp, dur], [amp * 0.55, dur * 0.7]);
  wire(osc, filter, env, out.dest);
  runOscs([osc], start, start + dur + 0.05);
}
