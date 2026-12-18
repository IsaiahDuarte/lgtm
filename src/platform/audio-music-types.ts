/**
 * Types, track metadata, mix presets, and minimal WebAudio interfaces for the procedural
 * ambient music engine (zero external audio files).
 */
import type { ActNumber } from "../core/domain-types";
import type { ExtendedAudioContextState } from "./audio-engine";

/** Canonical IDs for the 5 procedural ambient soundtrack tracks. */
export type MusicTrackId = "terminal" | "felt" | "ambient" | "groove" | "swarm";

/** User music track selection ("auto" matches the active story act). */
export type MusicTrackPref = "auto" | MusicTrackId;

/** Dynamic mix mood driven by live gameplay state. */
export type MusicMood = "normal" | "flow" | "minigame";

/** UI dropdown/selector entry for the Settings music track picker. */
export interface MusicTrackOption {
  readonly id: MusicTrackPref;
  readonly label: string;
}

/** Mix filter cutoff and relative gain for a gameplay mood. */
export interface MusicMoodMix {
  readonly gain: number;
  readonly lpfHz: number;
}

/** Ordered list of all concrete procedural music track IDs. */
export const MUSIC_TRACK_IDS: readonly MusicTrackId[] = [
  "terminal",
  "felt",
  "ambient",
  "groove",
  "swarm",
];

/** Ordered selector options for Settings UI (auto-by-act plus all 5 tracks). */
export const MUSIC_TRACK_OPTIONS: readonly MusicTrackOption[] = [
  { id: "auto", label: "Auto (By Act)" },
  { id: "terminal", label: "Late-Night Terminal" },
  { id: "felt", label: "Felt Keys & Coffee" },
  { id: "ambient", label: "Deep Focus Tape" },
  { id: "groove", label: "Ship It Groove" },
  { id: "swarm", label: "Act 3 Swarm Pulse" },
];

/** Dynamic mix parameters matching the auditioned studio curves. */
export const MUSIC_MOOD_MIX: Readonly<Record<MusicMood, MusicMoodMix>> = {
  normal: { gain: 1.0, lpfHz: 4200 },
  flow: { gain: 1.18, lpfHz: 8800 },
  minigame: { gain: 0.398, lpfHz: 1150 },
};

const VALID_TRACK_PREFS: ReadonlySet<string> = new Set<MusicTrackPref>([
  "auto",
  ...MUSIC_TRACK_IDS,
]);

/** Runtime type guard validating untrusted music track preferences. */
export function isMusicTrackPref(value: unknown): value is MusicTrackPref {
  return typeof value === "string" && VALID_TRACK_PREFS.has(value);
}

/** Maps a story act to its default soundtrack track when set to "auto". */
export function resolveActTrack(act: ActNumber): MusicTrackId {
  if (act === 1) return "terminal";
  if (act === 2) return "groove";
  return "swarm";
}

/** Resolves a user track preference + active act to a concrete MusicTrackId. */
export function resolveTrackId(pref: MusicTrackPref, act: ActNumber): MusicTrackId {
  return pref === "auto" ? resolveActTrack(act) : pref;
}

/** Minimal AudioParam surface shared by browser WebAudio and pure unit-test fakes. */
export interface MusicAudioParam {
  value: number;
  setValueAtTime(value: number, startTime: number): unknown;
  linearRampToValueAtTime(value: number, endTime: number): unknown;
  exponentialRampToValueAtTime(value: number, endTime: number): unknown;
  setTargetAtTime(target: number, startTime: number, timeConstant: number): unknown;
}

/** Minimal AudioNode surface for graph wiring and teardown. */
export interface MusicAudioNode {
  connect(destination: unknown): unknown;
  disconnect?(): void;
}

export interface MusicGainNode extends MusicAudioNode {
  readonly gain: MusicAudioParam;
}

export interface MusicOscillatorNode extends MusicAudioNode {
  type: OscillatorType;
  readonly frequency: MusicAudioParam;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface MusicBiquadFilterNode extends MusicAudioNode {
  type: BiquadFilterType;
  readonly frequency: MusicAudioParam;
  readonly Q: MusicAudioParam;
  readonly gain: MusicAudioParam;
}

export interface MusicBufferSourceNode extends MusicAudioNode {
  buffer: AudioBuffer | null;
  loop: boolean;
  start(when?: number, offset?: number): void;
  stop(when?: number): void;
}

export interface MusicConvolverNode extends MusicAudioNode {
  buffer: AudioBuffer | null;
}

export interface MusicCompressorNode extends MusicAudioNode {
  readonly threshold: MusicAudioParam;
  readonly knee: MusicAudioParam;
  readonly ratio: MusicAudioParam;
  readonly attack: MusicAudioParam;
  readonly release: MusicAudioParam;
}

/** Minimal AudioContext surface satisfied structurally by browser AudioContext. */
export interface MusicAudioContext {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly state: ExtendedAudioContextState;
  readonly destination: unknown;
  createGain(): MusicGainNode;
  createOscillator(): MusicOscillatorNode;
  createBiquadFilter(): MusicBiquadFilterNode;
  createBuffer(numberOfChannels: number, length: number, sampleRate: number): AudioBuffer;
  createBufferSource(): MusicBufferSourceNode;
  createConvolver?(): MusicConvolverNode;
  createDynamicsCompressor?(): MusicCompressorNode;
  resume(): Promise<void>;
  suspend?(): Promise<void>;
  close(): Promise<void>;
}

/** Cached deterministic noise buffers shared across all tracks in one AudioContext. */
export interface MusicNoiseBuffers {
  readonly whiteNoise: AudioBuffer;
  readonly vinylNoise: AudioBuffer;
}

/** Cancels a scheduled interval or timeout callback. */
export type MusicTimerCancel = () => void;

/** Injectable timer driver for deterministic lookahead and fadeout tests. */
export interface MusicTimerDriver {
  setInterval(fn: () => void, ms: number): MusicTimerCancel;
  setTimeout(fn: () => void, ms: number): MusicTimerCancel;
}

/** Minimal document visibility surface satisfied structurally by browser `document`. */
export interface MusicVisibilitySource {
  readonly hidden: boolean;
  addEventListener(type: "visibilitychange", listener: () => void): void;
  removeEventListener(type: "visibilitychange", listener: () => void): void;
}

/** Compact `[freqHz, startSec, durationSec, peakAmp]` tuple for melodic music voices. */
export type MusicNote = readonly [freq: number, start: number, dur: number, amp: number];

/** Live mix settings applied to the music filter/gain bus. */
export interface MusicMixSettings {
  readonly volume: number;
  readonly muted: boolean;
  readonly mood: MusicMood;
}

/** Tuning parameters for filtered noise brush, shaker, and felt hammer transients. */
export interface BrushOpts {
  readonly amp?: number;
  readonly freq?: number;
  readonly dur?: number;
  readonly q?: number;
  readonly attack?: number;
}

/** Context + destination bundle matching audio-synth's SynthOutput pattern. */
export interface MusicVoiceOut {
  readonly ctx: MusicAudioContext;
  readonly dest: MusicAudioNode;
}

/** Connected mix bus nodes for dynamic LPF/gain mood transitions and master volume control. */
export interface MusicMixBus {
  readonly stateFilter: MusicBiquadFilterNode;
  readonly stateGain: MusicGainNode;
  readonly musicBus: MusicGainNode;
  readonly buffers: MusicNoiseBuffers;
}

/** Runtime context passed to each procedural track scheduler on start. */
export interface MusicTrackRuntime {
  readonly ctx: MusicAudioContext;
  readonly dest: MusicAudioNode;
  readonly buffers: MusicNoiseBuffers;
  readonly timers: MusicTimerDriver;
  readonly isPaused: () => boolean;
}

/** Teardown callback returned when a track starts. */
export type MusicTrackStopper = () => void;

/** Controller API for LGTM's procedural ambient soundtrack engine. */
export interface MusicEngine {
  unlock(): boolean;
  setVolume(volume: number): void;
  getVolume(): number;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
  setTrack(pref: MusicTrackPref): void;
  getTrack(): MusicTrackPref;
  getActiveTrackId(): MusicTrackId | null;
  setMood(mood: MusicMood): void;
  getMood(): MusicMood;
  setAct(act: ActNumber): void;
  getAct(): ActNumber;
  isPlaying(): boolean;
  stop(): void;
  dispose(): void;
}

/** Configuration options for creating a MusicEngine instance. */
export interface MusicEngineOptions {
  readonly volume?: number;
  readonly muted?: boolean;
  readonly track?: MusicTrackPref;
  readonly act?: ActNumber;
  readonly mood?: MusicMood;
  readonly createContext?: () => MusicAudioContext | null;
  readonly timers?: MusicTimerDriver;
  readonly visibility?: MusicVisibilitySource | null;
}
