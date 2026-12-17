/**
 * Synthesized WebAudio recipes (engineering.md §9: no audio files). Pure functions of
 * (context, destination, start time, variation seed): every node is created per call, scheduled at
 * `now`, ramped to silence and stopped so it can be collected. No AudioContext creation, no DOM.
 */
import type { DomainEvent } from "../core/events";

export type SoundPatch = (
  ctx: AudioContext,
  destination: GainNode,
  now: number,
  variationSeed: number,
) => void;
export type SoundChannel = "keyboard" | "sfx";
export interface SoundCue {
  readonly channel: SoundChannel;
  readonly patch: SoundPatch;
}
export type SoundActionName = "keyClack" | "uiTap";
export type SoundKey = DomainEvent["type"] | SoundActionName;

const SILENT = 0.0001;
const STOP_PADDING_SEC = 0.05;
const NOISE_SECONDS = 1;
const UINT32_RANGE = 4294967296;
const DETUNE_SPREAD = 0.04;
const NOISE_Q = 0.9;
const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

interface Envelope {
  readonly start: number;
  readonly attack: number;
  readonly decay: number;
  readonly peak: number;
}
interface Output {
  readonly ctx: AudioContext;
  readonly destination: AudioNode;
}
/** A fixed frequency, or a `[from, to]` exponential sweep over the envelope. */
type Frequency = number | readonly [number, number];

/** Deterministic hash of a seed (+ salt) into [0, 1); the same seed always sounds the same. */
export function variationUnit(seed: number, salt = 0): number {
  const base = Number.isFinite(seed) ? Math.trunc(seed) : 0;
  let hash = Math.imul(base ^ Math.imul(salt + 1, 0x9e3779b1), 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return (hash >>> 0) / UINT32_RANGE;
}

function detune(seed: number, salt = 0): number {
  return 1 + (variationUnit(seed, salt) - 0.5) * DETUNE_SPREAD;
}

function env(start: number, attack: number, decay: number, peak: number): Envelope {
  return { start, attack, decay, peak };
}

function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const cached = noiseCache.get(ctx);
  if (cached) return cached;
  const length = Math.floor(ctx.sampleRate * NOISE_SECONDS);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) samples[i] = variationUnit(i, 7) * 2 - 1;
  noiseCache.set(ctx, buffer);
  return buffer;
}

function envelopeGain(ctx: BaseAudioContext, shape: Envelope): GainNode {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(SILENT, shape.start);
  gain.gain.exponentialRampToValueAtTime(shape.peak, shape.start + shape.attack);
  gain.gain.exponentialRampToValueAtTime(SILENT, shape.start + shape.attack + shape.decay);
  return gain;
}

function schedule(param: AudioParam, frequency: Frequency, start: number, sweepEnd: number): void {
  const [from, to] = typeof frequency === "number" ? [frequency, frequency] : frequency;
  param.setValueAtTime(from, start);
  if (to !== from) param.exponentialRampToValueAtTime(to, sweepEnd);
}

function stopTime(shape: Envelope): number {
  return shape.start + shape.attack + shape.decay + STOP_PADDING_SEC;
}

function tone(out: Output, type: OscillatorType, frequency: Frequency, shape: Envelope): void {
  const osc = out.ctx.createOscillator();
  osc.type = type;
  schedule(osc.frequency, frequency, shape.start, shape.start + shape.attack + shape.decay);
  osc.connect(envelopeGain(out.ctx, shape)).connect(out.destination);
  osc.start(shape.start);
  osc.stop(stopTime(shape));
}

function noise(
  out: Output,
  type: BiquadFilterType,
  frequency: Frequency,
  shape: Envelope,
  offset = 0,
): void {
  const source = out.ctx.createBufferSource();
  source.buffer = noiseBuffer(out.ctx);
  source.loop = true;
  const filter = out.ctx.createBiquadFilter();
  filter.type = type;
  filter.Q.value = NOISE_Q;
  schedule(filter.frequency, frequency, shape.start, shape.start + shape.attack);
  source.connect(filter).connect(envelopeGain(out.ctx, shape)).connect(out.destination);
  source.start(shape.start, offset * NOISE_SECONDS * 0.5);
  source.stop(stopTime(shape));
}

/** Cozy key clack: short band-passed noise tick plus a tiny pitched click, varied per seed. */
export const playKeyClack: SoundPatch = (ctx, destination, now, seed) => {
  const out = { ctx, destination };
  const pitch = variationUnit(seed, 1);
  const level = variationUnit(seed, 2);
  const length = variationUnit(seed, 3);
  const shape = env(now, 0.002, 0.035 + length * 0.02, 0.16 + level * 0.06);
  noise(out, "bandpass", 1800 + pitch * 1400, shape, pitch);
  const click = 420 + level * 160;
  tone(out, "triangle", [click, click * 0.7], env(now, 0.001, 0.02, 0.045));
};

/** Crisp, soft snap for an accepted hunk. */
export const playLgtmSnap: SoundPatch = (ctx, destination, now, seed) => {
  const out = { ctx, destination };
  const tune = detune(seed);
  noise(out, "highpass", 2500, env(now, 0.002, 0.03, 0.18));
  tone(out, "sine", [1320 * tune, 880 * tune], env(now, 0.003, 0.06, 0.12));
};

/** Low "ka-chunk" thump followed by a latch click. */
export const playCommitStamp: SoundPatch = (ctx, destination, now, seed) => {
  const out = { ctx, destination };
  const tune = detune(seed);
  tone(out, "sine", [140 * tune, 60], env(now, 0.004, 0.18, 0.45));
  noise(out, "lowpass", 900, env(now, 0.003, 0.08, 0.22));
  const click = now + 0.06;
  noise(out, "highpass", 3000, env(click, 0.001, 0.02, 0.12));
  tone(out, "triangle", 1800 * tune, env(click, 0.001, 0.015, 0.04));
};

/** Two-note bright chime (C6 → G6) for an Eagle Eye catch. */
export const playEagleEyeChime: SoundPatch = (ctx, destination, now, seed) => {
  const out = { ctx, destination };
  const tune = detune(seed);
  tone(out, "sine", 1046.5 * tune, env(now, 0.005, 0.35, 0.15));
  tone(out, "sine", 1568 * tune, env(now + 0.09, 0.005, 0.45, 0.13));
};

/** Filtered noise sweep upward with a soft tonal tail for a shipped feature. */
export const playDeployWhoosh: SoundPatch = (ctx, destination, now, seed) => {
  const out = { ctx, destination };
  noise(out, "bandpass", [300, 3200], env(now, 0.25, 0.45, 0.16), variationUnit(seed));
  tone(out, "sine", 660 * detune(seed), env(now + 0.35, 0.02, 0.4, 0.04));
};

/** Short, gentle downward boing for a bounced PR. */
export const playPrBounce: SoundPatch = (ctx, destination, now, seed) => {
  const out = { ctx, destination };
  const tune = detune(seed);
  tone(out, "triangle", [520 * tune, 220], env(now, 0.005, 0.22, 0.15));
  tone(out, "triangle", [330 * tune, 180], env(now + 0.12, 0.005, 0.18, 0.08));
};

const PAGE_NOTES = [880, 660, 880, 660] as const;
const PAGE_STEP_SEC = 0.2;

/** Two-tone phone-style page (~0.8 s), soft triangle waves so it never turns harsh. */
export const playIncidentPage: SoundPatch = (ctx, destination, now, seed) => {
  const tune = detune(seed);
  PAGE_NOTES.forEach((freq, index) => {
    const shape = env(now + index * PAGE_STEP_SEC, 0.01, 0.14, 0.12);
    tone({ ctx, destination }, "triangle", freq * tune, shape);
  });
};

const FLOW_CHORD = [220, 277.18, 329.63] as const;

/** Warm A-major pad swelling in and out over ~1.5 s. */
export const playFlowSwell: SoundPatch = (ctx, destination, now, seed) => {
  FLOW_CHORD.forEach((freq, index) => {
    tone({ ctx, destination }, "sine", freq * detune(seed, index), env(now, 0.6, 0.9, 0.07));
  });
};

const GOLDEN_ARPEGGIO = [1046.5, 1318.5, 1568, 2093] as const;
const GOLDEN_STEP_SEC = 0.07;

/** Sparkly rising arpeggio with a faint high shimmer. */
export const playGoldenChime: SoundPatch = (ctx, destination, now, seed) => {
  const out = { ctx, destination };
  const tune = detune(seed);
  GOLDEN_ARPEGGIO.forEach((freq, index) => {
    tone(out, "sine", freq * tune, env(now + index * GOLDEN_STEP_SEC, 0.004, 0.3, 0.1));
  });
  noise(out, "highpass", 6000, env(now, 0.05, 0.25, 0.035));
};

/** Soft two-step coin pop for a purchase. */
export const playUpgradeBuy: SoundPatch = (ctx, destination, now, seed) => {
  const out = { ctx, destination };
  const tune = detune(seed);
  tone(out, "triangle", 988 * tune, env(now, 0.003, 0.08, 0.1));
  tone(out, "triangle", 1319 * tune, env(now + 0.06, 0.003, 0.18, 0.1));
};

/** Barely-there tick for generic UI taps. */
export const playUiTap: SoundPatch = (ctx, destination, now, seed) => {
  tone({ ctx, destination }, "sine", 660 * detune(seed), env(now, 0.002, 0.03, 0.05));
};

const SOUND_CUES = {
  HunkStreamed: { channel: "keyboard", patch: playKeyClack },
  keyClack: { channel: "keyboard", patch: playKeyClack },
  uiTap: { channel: "sfx", patch: playUiTap },
  HunkAccepted: { channel: "sfx", patch: playLgtmSnap },
  CommitLanded: { channel: "sfx", patch: playCommitStamp },
  BugCaught: { channel: "sfx", patch: playEagleEyeChime },
  TicketShipped: { channel: "sfx", patch: playDeployWhoosh },
  PrBounced: { channel: "sfx", patch: playPrBounce },
  IncidentTriggered: { channel: "sfx", patch: playIncidentPage },
  FlowStateActivated: { channel: "sfx", patch: playFlowSwell },
  GoldenPromptActivated: { channel: "sfx", patch: playGoldenChime },
  UpgradePurchased: { channel: "sfx", patch: playUpgradeBuy },
} as const satisfies Readonly<Partial<Record<SoundKey, SoundCue>>>;

/** Sound cue per DomainEvent type / UI action; events without an entry are silent. */
export const SOUND_PATCHES: Readonly<Partial<Record<SoundKey, SoundCue>>> = SOUND_CUES;
