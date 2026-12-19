/** Independent audio buses matching the Settings volume sliders (spec-v1.md §9). */
export type SoundChannel = "keyboard" | "sfx";

/** Minimal GainNode surface required by the WebAudio engine. */
export interface AudioGainLike {
  readonly gain: { value: number };
  connect(destination: unknown): unknown;
}

/** Minimal DynamicsCompressorNode surface for the optional master soft limiter. */
export interface AudioCompressorLike {
  readonly threshold: { value: number };
  readonly knee: { value: number };
  readonly ratio: { value: number };
  readonly attack: { value: number };
  readonly release: { value: number };
  connect(destination: unknown): unknown;
}

/** Minimal BiquadFilterNode surface for the optional warm high-shelf master filter. */
export interface AudioMasterFilterLike {
  type: BiquadFilterType;
  readonly frequency: { value: number };
  readonly gain: { value: number };
  connect(destination: unknown): unknown;
}

/** AudioContext lifecycle states including iOS Safari's non-standard "interrupted" state. */
export type ExtendedAudioContextState = AudioContextState | "interrupted";

/** Minimal AudioContext surface required by the WebAudio engine. */
export interface AudioContextLike<TGain extends AudioGainLike = GainNode> {
  readonly currentTime: number;
  readonly state: ExtendedAudioContextState;
  readonly destination: unknown;
  createGain(): TGain;
  createDynamicsCompressor?(): AudioCompressorLike;
  createBiquadFilter?(): AudioMasterFilterLike;
  resume(): Promise<void>;
  close(): Promise<void>;
}

/** Procedural sound recipe contract implemented by src/platform/audio-sounds.ts. */
export type SoundPatch = (
  ctx: AudioContext,
  destination: GainNode,
  now: number,
  variationSeed: number,
) => void;

/** Generic patch signature parameterized over an injectable AudioContextLike for pure tests. */
export type SoundPatchFor<TCtx extends AudioContextLike<TGain>, TGain extends AudioGainLike> = (
  ctx: TCtx,
  destination: TGain,
  now: number,
  variationSeed: number,
) => void;

/** Volume levels for the independent keyboard clack and SFX buses (each in [0, 1]). */
export interface AudioVolumeLevels {
  readonly keyboardVolume: number;
  readonly sfxVolume: number;
}

/** Injectable WebAudio engine; `play`'s optional `gainScale` (default 1) attenuates one cue. */
export interface AudioEngineLike<
  TGain extends AudioGainLike,
  TCtx extends AudioContextLike<TGain>,
> {
  unlock(): boolean;
  setVolumes(volumes: AudioVolumeLevels): void;
  getVolumes(): AudioVolumeLevels;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
  play(
    channel: SoundChannel,
    patch: SoundPatchFor<TCtx, TGain>,
    variationSeed?: number,
    gainScale?: number,
  ): boolean;
  dispose(): void;
}

/** Thin WebAudio engine managing lazy context lifecycle, channel gains, and safe playback. */
export type AudioEngine = AudioEngineLike<GainNode, AudioContext>;

/** Volume and mute initialization options shared across engine constructors. */
export interface AudioEngineInit {
  readonly keyboardVolume?: number;
  readonly sfxVolume?: number;
  readonly muted?: boolean;
}

/** Options for creating a browser AudioEngine instance. */
export interface AudioEngineOptions extends AudioEngineInit {
  readonly createContext?: () => AudioContext | null;
}

const DEFAULT_KEYBOARD_VOLUME = 0.7;
const DEFAULT_SFX_VOLUME = 0.8;
const MASTER_HIGHSHELF_HZ = 10_500;
const MASTER_HIGHSHELF_GAIN_DB = -3.5;
const LIMITER_THRESHOLD_DB = -10;
const LIMITER_KNEE_DB = 18;
const LIMITER_RATIO = 6;
const LIMITER_ATTACK_SEC = 0.003;
const LIMITER_RELEASE_SEC = 0.14;

function clampVolume(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

function createBrowserAudioContext(): AudioContext | null {
  try {
    if (typeof globalThis.AudioContext !== "function") return null;
    return new globalThis.AudioContext();
  } catch {
    return null;
  }
}

interface EngineNodes<TCtx extends AudioContextLike<TGain>, TGain extends AudioGainLike> {
  readonly ctx: TCtx;
  readonly keyboardGain: TGain;
  readonly sfxGain: TGain;
}

function applyChannelGains<TCtx extends AudioContextLike<TGain>, TGain extends AudioGainLike>(
  nodes: EngineNodes<TCtx, TGain> | null,
  volumes: AudioVolumeLevels,
  muted: boolean,
): void {
  if (nodes === null) return;
  nodes.keyboardGain.gain.value = muted ? 0 : volumes.keyboardVolume;
  nodes.sfxGain.gain.value = muted ? 0 : volumes.sfxVolume;
}

function resumeIfSuspended(ctx: AudioContextLike<AudioGainLike>): void {
  if (ctx.state !== "suspended" && ctx.state !== "interrupted") return;
  try {
    void ctx.resume().catch(() => {
      // Ignore autoplay rejection until the next user gesture.
    });
  } catch {
    // Ignore synchronous resume errors on restricted platforms.
  }
}

function configureMasterBus(ctx: AudioContextLike<AudioGainLike>): unknown {
  if (typeof ctx.createDynamicsCompressor !== "function") return ctx.destination;
  try {
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = LIMITER_THRESHOLD_DB;
    limiter.knee.value = LIMITER_KNEE_DB;
    limiter.ratio.value = LIMITER_RATIO;
    limiter.attack.value = LIMITER_ATTACK_SEC;
    limiter.release.value = LIMITER_RELEASE_SEC;
    limiter.connect(ctx.destination);
    if (typeof ctx.createBiquadFilter !== "function") return limiter;
    const warmth = ctx.createBiquadFilter();
    warmth.type = "highshelf";
    warmth.frequency.value = MASTER_HIGHSHELF_HZ;
    warmth.gain.value = MASTER_HIGHSHELF_GAIN_DB;
    warmth.connect(limiter);
    return warmth;
  } catch {
    return ctx.destination;
  }
}

function initNodes<TCtx extends AudioContextLike<TGain>, TGain extends AudioGainLike>(
  factory: () => TCtx | null,
  volumes: AudioVolumeLevels,
  muted: boolean,
): EngineNodes<TCtx, TGain> | null {
  try {
    const ctx = factory();
    if (ctx === null) return null;
    const masterInput = configureMasterBus(ctx);
    const keyboardGain = ctx.createGain();
    const sfxGain = ctx.createGain();
    keyboardGain.connect(masterInput);
    sfxGain.connect(masterInput);
    const nodes: EngineNodes<TCtx, TGain> = { ctx, keyboardGain, sfxGain };
    applyChannelGains(nodes, volumes, muted);
    return nodes;
  } catch {
    return null;
  }
}

function closeContextSafely(ctx: AudioContextLike<AudioGainLike>): void {
  try {
    void ctx.close().catch(() => {
      // Ignore close errors during teardown.
    });
  } catch {
    // Ignore synchronous close errors.
  }
}

function clampVolumes(next: AudioVolumeLevels, fallback: AudioVolumeLevels): AudioVolumeLevels {
  return {
    keyboardVolume: clampVolume(next.keyboardVolume, fallback.keyboardVolume),
    sfxVolume: clampVolume(next.sfxVolume, fallback.sfxVolume),
  };
}

function resolveInitialVolumes(options: AudioEngineInit): AudioVolumeLevels {
  return clampVolumes(
    {
      keyboardVolume: options.keyboardVolume ?? DEFAULT_KEYBOARD_VOLUME,
      sfxVolume: options.sfxVolume ?? DEFAULT_SFX_VOLUME,
    },
    { keyboardVolume: DEFAULT_KEYBOARD_VOLUME, sfxVolume: DEFAULT_SFX_VOLUME },
  );
}

function runPatchSafely<TCtx extends AudioContextLike<TGain>, TGain extends AudioGainLike>(
  nodes: EngineNodes<TCtx, TGain>,
  channel: SoundChannel,
  patch: SoundPatchFor<TCtx, TGain>,
  variationSeed: number,
  gainScale: number,
): boolean {
  const bus = channel === "keyboard" ? nodes.keyboardGain : nodes.sfxGain;
  try {
    const destination = gainScale < 1 ? nodes.ctx.createGain() : bus;
    if (destination !== bus) {
      destination.gain.value = gainScale;
      destination.connect(bus);
    }
    patch(nodes.ctx, destination, nodes.ctx.currentTime, variationSeed);
    return true;
  } catch {
    return false;
  }
}

/** Creates an AudioEngine backed by a custom AudioContextLike factory (ideal for unit tests). */
export function createAudioEngineWithFactory<
  TGain extends AudioGainLike,
  TCtx extends AudioContextLike<TGain>,
>(factory: () => TCtx | null, options: AudioEngineInit = {}): AudioEngineLike<TGain, TCtx> {
  let volumes = resolveInitialVolumes(options);
  let muted = options.muted ?? false;
  let nodes: EngineNodes<TCtx, TGain> | null = null;

  function ensureNodes(): EngineNodes<TCtx, TGain> | null {
    nodes ??= initNodes(factory, volumes, muted);
    if (nodes !== null) resumeIfSuspended(nodes.ctx);
    return nodes;
  }

  return {
    unlock: () => ensureNodes() !== null,
    setVolumes(next: AudioVolumeLevels): void {
      volumes = clampVolumes(next, volumes);
      applyChannelGains(nodes, volumes, muted);
    },
    getVolumes: () => ({ ...volumes }),
    setMuted(nextMuted: boolean): void {
      muted = nextMuted;
      applyChannelGains(nodes, volumes, muted);
    },
    isMuted: () => muted,
    play(channel, patch, variationSeed = 0, gainScale = 1): boolean {
      const level = channel === "keyboard" ? volumes.keyboardVolume : volumes.sfxVolume;
      const scale = Number.isFinite(gainScale) ? Math.min(1, gainScale) : 1;
      if (muted || level <= 0 || scale <= 0) return false;
      const active = ensureNodes();
      return active === null ? false : runPatchSafely(active, channel, patch, variationSeed, scale);
    },
    dispose(): void {
      if (nodes === null) return;
      const current = nodes;
      nodes = null;
      closeContextSafely(current.ctx);
    },
  };
}

/** Creates the production WebAudio engine backed by browser AudioContext. */
export function createAudioEngine(options: AudioEngineOptions = {}): AudioEngine {
  return createAudioEngineWithFactory<GainNode, AudioContext>(
    options.createContext ?? createBrowserAudioContext,
    options,
  );
}
