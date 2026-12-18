/**
 * Warm procedural WebAudio synthesis primitives (engineering.md §9: no audio files).
 * Pure functions over a minimal SynthAudioContext surface so both browser AudioContext and pure
 * unit-test fakes execute the exact same node graph without casts.
 */

export interface SynthAudioParam {
  value: number;
  setValueAtTime(value: number, startTime: number): unknown;
  exponentialRampToValueAtTime(value: number, endTime: number): unknown;
}

export interface SynthAudioNode {
  connect(destination: unknown): unknown;
}

export interface SynthGainNode extends SynthAudioNode {
  readonly gain: SynthAudioParam;
}

export interface SynthOscillatorNode extends SynthAudioNode {
  type: OscillatorType;
  readonly frequency: SynthAudioParam;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface SynthBiquadFilterNode extends SynthAudioNode {
  type: BiquadFilterType;
  readonly frequency: SynthAudioParam;
  readonly Q: SynthAudioParam;
}

export interface SynthBufferSourceNode extends SynthAudioNode {
  buffer: AudioBuffer | null;
  loop: boolean;
  start(when?: number, offset?: number): void;
  stop(when?: number): void;
}

export interface SynthAudioContext {
  readonly sampleRate: number;
  createGain(): SynthGainNode;
  createOscillator(): SynthOscillatorNode;
  createBiquadFilter(): SynthBiquadFilterNode;
  createBuffer(numberOfChannels: number, length: number, sampleRate: number): AudioBuffer;
  createBufferSource(): SynthBufferSourceNode;
}

/** Procedural sound patch compatible with both browser AudioContext and test contexts. */
export type SynthPatch = (
  ctx: SynthAudioContext,
  destination: SynthAudioNode,
  now: number,
  variationSeed: number,
) => void;

export interface Envelope {
  readonly start: number;
  readonly attack: number;
  readonly decay: number;
  readonly peak: number;
}

export interface SynthOutput {
  readonly ctx: SynthAudioContext;
  readonly destination: SynthAudioNode;
}

/** A fixed frequency, or a `[from, to]` exponential sweep over the envelope. */
export type Frequency = number | readonly [number, number];

export interface NoiseOptions {
  readonly offset?: number;
  readonly q?: number;
  readonly sweepFull?: boolean;
}

export interface WarmNoteOptions {
  readonly type?: OscillatorType;
  readonly lowpassHz?: number;
  readonly overtoneMultiple?: number;
  readonly overtoneLevel?: number;
  readonly overtoneDecayScale?: number;
}

export interface ArpeggioOptions extends WarmNoteOptions {
  readonly start: number;
  readonly stepSec: number;
  readonly attack: number;
  readonly decay: number;
  readonly peak: number;
  readonly seed: number;
  readonly spread?: number;
}

export const SILENT = 0.0001;
const STOP_PADDING_SEC = 0.05;
const NOISE_SECONDS = 1;
const UINT32_RANGE = 4_294_967_296;
const DEFAULT_DETUNE_SPREAD = 0.036;
const DEFAULT_NOISE_Q = 0.9;
const WARM_FILTER_Q = 0.7;
const DEFAULT_WARM_LOWPASS_HZ = 4_800;

const noiseCache = new WeakMap<object, AudioBuffer>();

/** Deterministic hash of a seed (+ salt) into [0, 1); the same seed always sounds the same. */
export function variationUnit(seed: number, salt = 0): number {
  const base = Number.isFinite(seed) ? Math.trunc(seed) : 0;
  let hash = Math.imul(base ^ Math.imul(salt + 1, 0x9e3779b1), 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return (hash >>> 0) / UINT32_RANGE;
}

/** Subtle deterministic pitch multiplier centered on 1.0 for natural mechanical variation. */
export function detune(seed: number, salt = 0, spread = DEFAULT_DETUNE_SPREAD): number {
  return 1 + (variationUnit(seed, salt) - 0.5) * spread;
}

/** Constructs an attack-decay amplitude envelope starting at `start` seconds. */
export function env(start: number, attack: number, decay: number, peak: number): Envelope {
  return { start, attack, decay, peak: Math.max(peak, SILENT * 2) };
}

function noiseBuffer(ctx: SynthAudioContext): AudioBuffer {
  const cached = noiseCache.get(ctx);
  if (cached) return cached;
  const length = Math.max(1, Math.floor(ctx.sampleRate * NOISE_SECONDS));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) samples[i] = variationUnit(i, 7) * 2 - 1;
  noiseCache.set(ctx, buffer);
  return buffer;
}

function envelopeGain(ctx: SynthAudioContext, shape: Envelope): SynthGainNode {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(SILENT, shape.start);
  gain.gain.exponentialRampToValueAtTime(shape.peak, shape.start + shape.attack);
  gain.gain.exponentialRampToValueAtTime(SILENT, shape.start + shape.attack + shape.decay);
  return gain;
}

function scheduleParam(
  param: SynthAudioParam,
  frequency: Frequency,
  start: number,
  sweepEnd: number,
): void {
  const [from, to] = typeof frequency === "number" ? [frequency, frequency] : frequency;
  param.setValueAtTime(from, start);
  if (to !== from) param.exponentialRampToValueAtTime(to, sweepEnd);
}

function stopTime(shape: Envelope): number {
  return shape.start + shape.attack + shape.decay + STOP_PADDING_SEC;
}

/** Plays a single oscillator with an exponential envelope and optional warm low-pass shaping. */
export function tone(
  out: SynthOutput,
  type: OscillatorType,
  frequency: Frequency,
  shape: Envelope,
  lowpassHz?: number,
): void {
  const osc = out.ctx.createOscillator();
  osc.type = type;
  scheduleParam(osc.frequency, frequency, shape.start, shape.start + shape.attack + shape.decay);
  const amp = envelopeGain(out.ctx, shape);
  if (lowpassHz !== undefined) {
    const filter = out.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(lowpassHz, shape.start);
    filter.Q.value = WARM_FILTER_Q;
    osc.connect(filter);
    filter.connect(amp);
  } else {
    osc.connect(amp);
  }
  amp.connect(out.destination);
  osc.start(shape.start);
  osc.stop(stopTime(shape));
}

/** Plays a warm acoustic-like note with low-pass shaping and an optional faster-decaying overtone. */
export function warmNote(
  out: SynthOutput,
  frequency: Frequency,
  shape: Envelope,
  options: WarmNoteOptions = {},
): void {
  const lowpassHz = options.lowpassHz ?? DEFAULT_WARM_LOWPASS_HZ;
  tone(out, options.type ?? "triangle", frequency, shape, lowpassHz);
  if (options.overtoneMultiple === undefined || options.overtoneLevel === undefined) return;
  const mult = options.overtoneMultiple;
  const overtoneFreq: Frequency =
    typeof frequency === "number" ? frequency * mult : [frequency[0] * mult, frequency[1] * mult];
  const overtoneDecay = shape.decay * (options.overtoneDecayScale ?? 0.52);
  tone(
    out,
    "sine",
    overtoneFreq,
    env(shape.start, shape.attack, overtoneDecay, shape.peak * options.overtoneLevel),
    lowpassHz,
  );
}

/** Plays a filtered deterministic noise burst (cached per AudioContext) and stops cleanly. */
export function noise(
  out: SynthOutput,
  type: BiquadFilterType,
  frequency: Frequency,
  shape: Envelope,
  options: NoiseOptions = {},
): void {
  const source = out.ctx.createBufferSource();
  source.buffer = noiseBuffer(out.ctx);
  source.loop = true;
  const filter = out.ctx.createBiquadFilter();
  filter.type = type;
  filter.Q.value = options.q ?? DEFAULT_NOISE_Q;
  const sweepEnd = options.sweepFull
    ? shape.start + shape.attack + shape.decay * 0.8
    : shape.start + shape.attack;
  scheduleParam(filter.frequency, frequency, shape.start, sweepEnd);
  const amp = envelopeGain(out.ctx, shape);
  source.connect(filter);
  filter.connect(amp);
  amp.connect(out.destination);
  source.start(shape.start, (options.offset ?? 0) * NOISE_SECONDS * 0.5);
  source.stop(stopTime(shape));
}

/** Plays a staggered or simultaneous warm chord with per-voice natural micro-detune. */
export function arpeggio(
  out: SynthOutput,
  frequencies: readonly number[],
  options: ArpeggioOptions,
): void {
  const spread = options.spread ?? 0.02;
  frequencies.forEach((freq, index) => {
    const start = options.start + index * options.stepSec;
    const shape = env(start, options.attack, options.decay, options.peak);
    warmNote(out, freq * detune(options.seed, index + 1, spread), shape, options);
  });
}
