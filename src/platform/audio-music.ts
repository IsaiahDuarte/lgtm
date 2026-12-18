/**
 * Procedural ambient MusicEngine controller: lazy WebAudio unlock on user gesture, smooth track
 * crossfading on act/track changes, dynamic game-state mix bus, tab-visibility pause/resume, and
 * zero timers/CPU when muted or volume is zero.
 */
import type { ActNumber } from "../core/domain-types";
import { applyMusicMixState, createMusicMixBus } from "./audio-music-synth";
import { MUSIC_TRACK_STARTERS } from "./audio-music-tracks";
import { resolveTrackId } from "./audio-music-types";
import type {
  MusicAudioContext,
  MusicEngine,
  MusicEngineOptions,
  MusicGainNode,
  MusicMixBus,
  MusicMood,
  MusicTimerCancel,
  MusicTimerDriver,
  MusicTrackId,
  MusicTrackPref,
  MusicTrackStopper,
  MusicVisibilitySource,
} from "./audio-music-types";
import { SILENT } from "./audio-synth";

export * from "./audio-music-types";

const DEFAULT_VOLUME = 0.45;

interface ActivePlayback {
  readonly id: MusicTrackId;
  readonly gain: MusicGainNode;
  readonly stop: MusicTrackStopper;
}

interface EngineState {
  volume: number;
  muted: boolean;
  trackPref: MusicTrackPref;
  act: ActNumber;
  mood: MusicMood;
  playingDesired: boolean;
  pausedByVisibility: boolean;
  disposed: boolean;
  visibilityBound: boolean;
  nodes: { readonly ctx: MusicAudioContext; readonly bus: MusicMixBus } | null;
  active: ActivePlayback | null;
  readonly pendingFades: Set<{ readonly gain: MusicGainNode; readonly cancel: MusicTimerCancel }>;
}

const clampVolume = (v: number, fallback: number): number =>
  Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;

function createBrowserContext(): MusicAudioContext | null {
  try {
    return typeof globalThis.AudioContext === "function" ? new globalThis.AudioContext() : null;
  } catch {
    return null;
  }
}

const DEFAULT_TIMERS: MusicTimerDriver = {
  setInterval(fn, ms) {
    const id = globalThis.setInterval(fn, ms);
    return () => {
      globalThis.clearInterval(id);
    };
  },
  setTimeout(fn, ms) {
    const id = globalThis.setTimeout(fn, ms);
    return () => {
      globalThis.clearTimeout(id);
    };
  },
};

function runSafely(fn: () => Promise<void> | undefined): void {
  try {
    void fn()?.catch(() => undefined);
  } catch {
    // Ignore WebAudio lifecycle errors.
  }
}

function disconnectSafely(node: MusicGainNode): void {
  try {
    node.disconnect?.();
  } catch {
    // Ignore disconnected nodes.
  }
}

function stopPlayback(state: EngineState, timers: MusicTimerDriver, crossfade: boolean): void {
  const current = state.active;
  state.active = null;
  current?.stop();
  if (!crossfade || current === null || state.nodes === null || state.disposed) {
    for (const fade of state.pendingFades) {
      fade.cancel();
      disconnectSafely(fade.gain);
    }
    state.pendingFades.clear();
    if (current !== null) disconnectSafely(current.gain);
    return;
  }
  current.gain.gain.setTargetAtTime(SILENT, state.nodes.ctx.currentTime, 0.16);
  const fade = {
    gain: current.gain,
    cancel: timers.setTimeout(() => {
      state.pendingFades.delete(fade);
      disconnectSafely(current.gain);
    }, 900),
  };
  state.pendingFades.add(fade);
}

function syncPlayback(state: EngineState, timers: MusicTimerDriver): void {
  const nodes = state.nodes;
  const audible =
    state.playingDesired &&
    !state.disposed &&
    !state.pausedByVisibility &&
    !state.muted &&
    state.volume > 0;
  if (!audible || nodes === null) {
    stopPlayback(state, timers, false);
    return;
  }
  const desired = resolveTrackId(state.trackPref, state.act);
  if (state.active?.id === desired) return;
  const switching = state.active !== null;
  if (switching) stopPlayback(state, timers, true);
  const gain = nodes.ctx.createGain();
  const now = nodes.ctx.currentTime;
  gain.gain.setValueAtTime(SILENT, now);
  gain.gain.linearRampToValueAtTime(1, now + (switching ? 0.5 : 0.25));
  gain.connect(nodes.bus.stateFilter);
  const stop = MUSIC_TRACK_STARTERS[desired]({
    ctx: nodes.ctx,
    dest: gain,
    buffers: nodes.bus.buffers,
    timers,
    isPaused: () => state.pausedByVisibility || state.muted || state.volume <= 0 || state.disposed,
  });
  state.active = { id: desired, gain, stop };
}

function syncMix(state: EngineState): void {
  if (state.nodes !== null) applyMusicMixState(state.nodes.bus, state.nodes.ctx, state);
}

function unlockEngine(
  state: EngineState,
  factory: () => MusicAudioContext | null,
  timers: MusicTimerDriver,
  vis: MusicVisibilitySource | null,
  onVis: () => void,
): boolean {
  state.playingDesired = true;
  if (state.disposed) return false;
  if (state.nodes === null) {
    try {
      const ctx = factory();
      if (ctx !== null) state.nodes = { ctx, bus: createMusicMixBus(ctx, state) };
    } catch {
      return false;
    }
  }
  if (state.nodes === null) return false;
  if (vis !== null && !state.visibilityBound) {
    vis.addEventListener("visibilitychange", onVis);
    state.visibilityBound = true;
  }
  state.pausedByVisibility = vis?.hidden ?? false;
  const ctx = state.nodes.ctx;
  if (!state.pausedByVisibility && (ctx.state === "suspended" || ctx.state === "interrupted")) {
    runSafely(() => ctx.resume());
  }
  syncMix(state);
  syncPlayback(state, timers);
  return true;
}

function disposeEngine(
  state: EngineState,
  timers: MusicTimerDriver,
  vis: MusicVisibilitySource | null,
  onVis: () => void,
): void {
  if (state.disposed) return;
  state.disposed = true;
  state.playingDesired = false;
  stopPlayback(state, timers, false);
  if (vis !== null && state.visibilityBound) {
    vis.removeEventListener("visibilitychange", onVis);
    state.visibilityBound = false;
  }
  const current = state.nodes;
  state.nodes = null;
  if (current !== null) runSafely(() => current.ctx.close());
}

function onVisibilityChange(
  state: EngineState,
  timers: MusicTimerDriver,
  vis: MusicVisibilitySource | null,
): void {
  if (state.disposed || vis === null) return;
  state.pausedByVisibility = vis.hidden;
  if (state.pausedByVisibility) {
    stopPlayback(state, timers, false);
    if (state.nodes?.ctx.state === "running") runSafely(() => state.nodes?.ctx.suspend?.());
    return;
  }
  const ctx = state.nodes?.ctx;
  if (ctx && (ctx.state === "suspended" || ctx.state === "interrupted")) {
    if (state.playingDesired && !state.muted && state.volume > 0) runSafely(() => ctx.resume());
  }
  syncPlayback(state, timers);
}

function bindSetters(state: EngineState, timers: MusicTimerDriver) {
  return {
    setVolume(next: number): void {
      const clamped = clampVolume(next, state.volume);
      if (clamped === state.volume) return;
      state.volume = clamped;
      syncMix(state);
      syncPlayback(state, timers);
    },
    setMuted(next: boolean): void {
      if (next === state.muted) return;
      state.muted = next;
      syncMix(state);
      syncPlayback(state, timers);
    },
    setTrack(pref: MusicTrackPref): void {
      if (pref === state.trackPref) return;
      state.trackPref = pref;
      syncPlayback(state, timers);
    },
    setMood(mood: MusicMood): void {
      if (mood === state.mood) return;
      state.mood = mood;
      syncMix(state);
    },
    setAct(act: ActNumber): void {
      if (act === state.act) return;
      state.act = act;
      syncPlayback(state, timers);
    },
    stop(): void {
      state.playingDesired = false;
      stopPlayback(state, timers, false);
    },
  };
}

/** Creates a procedural ambient MusicEngine instance (lazy WebAudio initialization). */
export function createMusicEngine(options: MusicEngineOptions = {}): MusicEngine {
  const factory = options.createContext ?? createBrowserContext;
  const timers = options.timers ?? DEFAULT_TIMERS;
  const browserDoc = typeof document === "undefined" ? null : document;
  const vis = options.visibility !== undefined ? options.visibility : browserDoc;
  const state: EngineState = {
    volume: clampVolume(options.volume ?? DEFAULT_VOLUME, DEFAULT_VOLUME),
    muted: options.muted ?? false,
    trackPref: options.track ?? "auto",
    act: options.act ?? 1,
    mood: options.mood ?? "normal",
    playingDesired: false,
    pausedByVisibility: vis?.hidden ?? false,
    disposed: false,
    visibilityBound: false,
    nodes: null,
    active: null,
    pendingFades: new Set(),
  };
  const onVis = (): void => {
    onVisibilityChange(state, timers, vis);
  };
  return {
    ...bindSetters(state, timers),
    unlock: () => unlockEngine(state, factory, timers, vis, onVis),
    getVolume: () => state.volume,
    isMuted: () => state.muted,
    getTrack: () => state.trackPref,
    getActiveTrackId: () => state.active?.id ?? null,
    getMood: () => state.mood,
    getAct: () => state.act,
    isPlaying: () => state.active !== null,
    dispose: () => {
      disposeEngine(state, timers, vis, onVis);
    },
  };
}
