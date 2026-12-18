import { describe, expect, it } from "vitest";
import type { ExtendedAudioContextState } from "./audio-engine";
import {
  createMusicEngine,
  isMusicTrackPref,
  MUSIC_MOOD_MIX,
  MUSIC_TRACK_IDS,
  MUSIC_TRACK_OPTIONS,
  resolveActTrack,
  resolveTrackId,
} from "./audio-music";
import {
  createReverbImpulse,
  createVinylNoiseBuffer,
  MUSIC_BUS_GAIN_SCALE,
} from "./audio-music-synth";
import type {
  MusicAudioContext,
  MusicAudioParam,
  MusicBiquadFilterNode,
  MusicGainNode,
  MusicTimerDriver,
  MusicVisibilitySource,
} from "./audio-music-types";

interface FakeParam extends MusicAudioParam {
  readonly targetCalls: number[];
}
interface FakeGain extends MusicGainNode {
  readonly gain: FakeParam;
  disconnected: boolean;
}
interface FakeFilter extends MusicBiquadFilterNode {
  readonly frequency: FakeParam;
}
interface FakeCtx extends MusicAudioContext {
  currentTime: number;
  state: ExtendedAudioContextState;
  readonly gains: FakeGain[];
  readonly filters: FakeFilter[];
  counts: { osc: number; conv: number; comp: number; res: number; sus: number; cls: number };
}

function makeParam(initial = 0): FakeParam {
  const targetCalls: number[] = [];
  const p: FakeParam = {
    value: initial,
    targetCalls,
    setValueAtTime: (v) => ((p.value = v), p),
    linearRampToValueAtTime: (v) => ((p.value = v), p),
    exponentialRampToValueAtTime: (v) => ((p.value = v), p),
    setTargetAtTime: (v) => (targetCalls.push(v), (p.value = v), p),
  };
  return p;
}

function makeCtx(initialState: ExtendedAudioContextState = "suspended"): FakeCtx {
  const gains: FakeGain[] = [];
  const filters: FakeFilter[] = [];
  const counts = { osc: 0, conv: 0, comp: 0, res: 0, sus: 0, cls: 0 };
  const noop = (): void => undefined;
  const pass = (d: unknown): unknown => d;
  const ctx: FakeCtx = {
    currentTime: 10,
    sampleRate: 2400,
    state: initialState,
    destination: {},
    gains,
    filters,
    counts,
    createGain() {
      const n: FakeGain = {
        gain: makeParam(1),
        disconnected: false,
        connect: pass,
        disconnect: () => {
          n.disconnected = true;
        },
      };
      gains.push(n);
      return n;
    },
    createOscillator: () => (
      (counts.osc += 1),
      { type: "sine", frequency: makeParam(440), connect: pass, start: noop, stop: noop }
    ),
    createBiquadFilter() {
      const n: FakeFilter = {
        type: "lowpass",
        frequency: makeParam(350),
        Q: makeParam(1),
        gain: makeParam(0),
        connect: pass,
      };
      filters.push(n);
      return n;
    },
    createBuffer(ch, len, sr) {
      const data = Array.from({ length: ch }, () => new Float32Array(len));
      return {
        sampleRate: sr,
        length: len,
        duration: len / sr,
        numberOfChannels: ch,
        getChannelData: (c) => data[c] ?? new Float32Array(len),
        copyFromChannel: noop,
        copyToChannel: noop,
      };
    },
    createBufferSource: () => ({
      buffer: null,
      loop: false,
      connect: pass,
      start: noop,
      stop: noop,
    }),
    createConvolver: () => ((counts.conv += 1), { buffer: null, connect: pass }),
    createDynamicsCompressor() {
      counts.comp += 1;
      const z = makeParam();
      return { threshold: z, knee: z, ratio: makeParam(1), attack: z, release: z, connect: pass };
    },
    resume: () => ((counts.res += 1), (ctx.state = "running"), Promise.resolve()),
    suspend: () => ((counts.sus += 1), (ctx.state = "suspended"), Promise.resolve()),
    close: () => ((counts.cls += 1), (ctx.state = "closed"), Promise.resolve()),
  };
  return ctx;
}

function makeHarness(initialState: ExtendedAudioContextState = "running", hidden = false) {
  const ctx = makeCtx(initialState);
  const intervals = new Set<() => void>();
  const timeouts = new Set<() => void>();
  const listeners = new Set<() => void>();
  let isHidden = hidden;
  const timers: MusicTimerDriver = {
    setInterval: (fn) => (
      intervals.add(fn),
      () => {
        intervals.delete(fn);
      }
    ),
    setTimeout: (fn) => (
      timeouts.add(fn),
      () => {
        timeouts.delete(fn);
      }
    ),
  };
  const vis: MusicVisibilitySource = {
    get hidden() {
      return isHidden;
    },
    addEventListener: (_t, fn) => {
      listeners.add(fn);
    },
    removeEventListener: (_t, fn) => {
      listeners.delete(fn);
    },
  };
  return {
    ctx,
    timers,
    vis,
    intervals,
    listeners,
    tick: () => {
      for (const fn of [...intervals]) fn();
    },
    flush: () => {
      for (const fn of [...timeouts]) {
        timeouts.delete(fn);
        fn();
      }
    },
    active: () => intervals.size + timeouts.size,
    setHidden: (next: boolean) => {
      isHidden = next;
      for (const fn of [...listeners]) fn();
    },
  };
}

describe("music track metadata & synth buffers", () => {
  it("exports all 5 approved tracks, auto-by-act mapping, and deterministic buffers", () => {
    expect(MUSIC_TRACK_OPTIONS.map((o) => o.id)).toEqual(["auto", ...MUSIC_TRACK_IDS]);
    expect([resolveActTrack(1), resolveActTrack(2), resolveActTrack(3)]).toEqual([
      "terminal",
      "groove",
      "swarm",
    ]);
    expect([resolveTrackId("auto", 2), resolveTrackId("felt", 3)]).toEqual(["groove", "felt"]);
    expect([isMusicTrackPref("auto"), isMusicTrackPref("dubstep")]).toEqual([true, false]);
    const ctx = makeCtx("running");
    const hasNonZero = (buf: AudioBuffer): boolean => buf.getChannelData(0).some((v) => v !== 0);
    expect(hasNonZero(createReverbImpulse(ctx, 0.2, 2.8))).toBe(true);
    expect(hasNonZero(createVinylNoiseBuffer(ctx))).toBe(true);
  });
});

describe("MusicEngine lifecycle, crossfading, mood mix, clamp, and visibility", () => {
  it("lazily creates context on unlock, wires reverb+limiter, and plays all 5 tracks", () => {
    let created = 0;
    const h = makeHarness("suspended");
    const engine = createMusicEngine({
      createContext: () => ((created += 1), h.ctx),
      timers: h.timers,
      visibility: null,
      volume: 0.5,
    });
    expect(created).toBe(0);
    expect(engine.unlock()).toBe(true);
    expect([created, h.ctx.counts.res, h.ctx.counts.conv, h.ctx.counts.comp]).toEqual([1, 1, 1, 1]);
    expect(engine.getActiveTrackId()).toBe("terminal");
    for (const trackId of MUSIC_TRACK_IDS) {
      const before = h.ctx.counts.osc;
      engine.setTrack(trackId);
      h.ctx.currentTime += 0.5;
      h.tick();
      expect(h.ctx.counts.osc, trackId).toBeGreaterThan(before);
    }
    h.flush();
    engine.dispose();
    expect([h.ctx.counts.cls, h.active()]).toEqual([1, 0]);
  });

  it("crossfades acts in auto mode and applies normal/flow/minigame dynamic mix curves", () => {
    const h = makeHarness("running");
    const opts = { createContext: () => h.ctx, timers: h.timers, visibility: null, volume: 0.5 };
    const engine = createMusicEngine({ ...opts, track: "auto", act: 1 });
    engine.unlock();
    const stateFilter = h.ctx.filters[0];
    const stateGain = h.ctx.gains[0];
    expect(stateFilter?.frequency.value).toBe(MUSIC_MOOD_MIX.normal.lpfHz);
    expect(h.ctx.gains[1]?.gain.value).toBeCloseTo(0.5 * MUSIC_BUS_GAIN_SCALE);
    engine.setMood("flow");
    expect([stateFilter?.frequency.value, stateGain?.gain.value]).toEqual([8800, 1.18]);
    engine.setMood("minigame");
    expect([stateFilter?.frequency.value, stateGain?.gain.value]).toEqual([1150, 0.398]);
    const firstTrackGain = h.ctx.gains[3];
    engine.setAct(2);
    expect(engine.getActiveTrackId()).toBe("groove");
    expect(firstTrackGain?.gain.targetCalls.length).toBeGreaterThan(0);
    h.flush();
    expect(firstTrackGain?.disconnected).toBe(true);
    engine.setAct(3);
    expect(engine.getActiveTrackId()).toBe("swarm");
    engine.dispose();
  });

  it("stops schedulers with zero timers when muted, volume is zero, or stopped", () => {
    const h = makeHarness("running");
    const opts = { createContext: () => h.ctx, timers: h.timers, visibility: null, volume: 0.6 };
    const engine = createMusicEngine(opts);
    engine.unlock();
    expect(h.intervals.size).toBe(1);
    engine.setMuted(true);
    expect([engine.isPlaying(), h.active()]).toEqual([false, 0]);
    engine.setMuted(false);
    expect(h.intervals.size).toBe(1);
    engine.setVolume(0);
    expect(h.active()).toBe(0);
    engine.setVolume(0.4);
    expect(h.intervals.size).toBe(1);
    engine.stop();
    expect(h.active()).toBe(0);
    engine.dispose();
  });

  it("clamps overdue nextTime after background-tab jumps and pauses/resumes on visibility", () => {
    const h = makeHarness("running", false);
    const opts = { createContext: () => h.ctx, timers: h.timers, visibility: h.vis };
    const engine = createMusicEngine({ ...opts, track: "groove" });
    engine.unlock();
    h.tick();
    const beforeJump = h.ctx.counts.osc;
    h.ctx.currentTime += 120;
    h.tick();
    expect(h.ctx.counts.osc - beforeJump).toBeGreaterThan(0);
    expect(h.ctx.counts.osc - beforeJump).toBeLessThan(20);
    h.setHidden(true);
    expect([h.ctx.counts.sus, h.active()]).toEqual([1, 0]);
    h.setHidden(false);
    expect([h.ctx.counts.res, h.intervals.size]).toEqual([1, 1]);
    engine.dispose();
    expect(h.listeners.size).toBe(0);
  });

  it("degrades safely when AudioContext is unavailable or throws", () => {
    expect(createMusicEngine({ createContext: () => null, visibility: null }).unlock()).toBe(false);
    const bad = (): never => {
      throw new Error("blocked");
    };
    expect(createMusicEngine({ createContext: bad, visibility: null }).unlock()).toBe(false);
  });
});
