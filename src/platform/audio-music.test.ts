import { describe, expect, it } from "vitest";
import type { ExtendedAudioContextState } from "./audio-engine";
import * as music from "./audio-music";
import * as synth from "./audio-music-synth";
import type * as types from "./audio-music-types";

type ParamOp = readonly ["set" | "lin" | "exp" | "target", number, number];
interface FakeParam extends types.MusicAudioParam {
  readonly ops: ParamOp[];
}
interface FakeGain extends types.MusicGainNode {
  readonly gain: FakeParam;
  disconnected: boolean;
}
interface FakeFilter extends types.MusicBiquadFilterNode {
  readonly frequency: FakeParam;
}
interface FakeCtx extends types.MusicAudioContext {
  currentTime: number;
  state: ExtendedAudioContextState;
  readonly gains: FakeGain[];
  readonly filters: FakeFilter[];
  counts: { osc: number; conv: number; comp: number; res: number; sus: number; cls: number };
}

function makeParam(initial = 0): FakeParam {
  const ops: ParamOp[] = [];
  const p: FakeParam = {
    value: initial,
    ops,
    setValueAtTime: (v, t) => (ops.push(["set", v, t]), (p.value = v), p),
    linearRampToValueAtTime: (v, t) => (ops.push(["lin", v, t]), (p.value = v), p),
    exponentialRampToValueAtTime: (v, t) => (ops.push(["exp", v, t]), (p.value = v), p),
    setTargetAtTime: (v, t) => (ops.push(["target", v, t]), (p.value = v), p),
  };
  return p;
}

function makeCtx(state: ExtendedAudioContextState = "suspended", sampleRate = 2400): FakeCtx {
  const gains: FakeGain[] = [];
  const filters: FakeFilter[] = [];
  const counts = { osc: 0, conv: 0, comp: 0, res: 0, sus: 0, cls: 0 };
  const noop = (): void => undefined;
  const pass = (d: unknown): unknown => d;
  const ctx: FakeCtx = {
    currentTime: 10,
    sampleRate,
    state,
    destination: {},
    gains,
    filters,
    counts,
    createGain: () => {
      const n: FakeGain = {
        gain: makeParam(1),
        disconnected: false,
        connect: pass,
        disconnect: () => void (n.disconnected = true),
      };
      gains.push(n);
      return n;
    },
    createOscillator: () => (
      (counts.osc += 1),
      { type: "sine", frequency: makeParam(440), connect: pass, start: noop, stop: noop }
    ),
    createBiquadFilter: () => {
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
  const timers: types.MusicTimerDriver = {
    setInterval: (fn) => (intervals.add(fn), () => void intervals.delete(fn)),
    setTimeout: (fn) => (timeouts.add(fn), () => void timeouts.delete(fn)),
  };
  const vis: types.MusicVisibilitySource = {
    get hidden() {
      return isHidden;
    },
    addEventListener: (_t, fn) => void listeners.add(fn),
    removeEventListener: (_t, fn) => void listeners.delete(fn),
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
    const { resolveActTrack, resolveTrackId, isMusicTrackPref } = music;
    expect(music.MUSIC_TRACK_OPTIONS.map((o) => o.id)).toEqual(["auto", ...music.MUSIC_TRACK_IDS]);
    expect([resolveActTrack(1), resolveActTrack(2), resolveActTrack(3)]).toEqual([
      "terminal",
      "groove",
      "swarm",
    ]);
    expect([resolveTrackId("auto", 2), resolveTrackId("felt", 3)]).toEqual(["groove", "felt"]);
    expect([isMusicTrackPref("auto"), isMusicTrackPref("dubstep")]).toEqual([true, false]);
    const ctx = makeCtx("running");
    const hasNonZero = (buf: AudioBuffer): boolean => buf.getChannelData(0).some((v) => v !== 0);
    expect(hasNonZero(synth.createReverbImpulse(ctx, 0.2, 2.8))).toBe(true);
    expect(hasNonZero(synth.createVinylNoiseBuffer(ctx))).toBe(true);
  });

  it("synthesizes click-free vinyl air with smooth sample deltas and seamless loop wrap", () => {
    const data = synth.createVinylNoiseBuffer(makeCtx("running", 48_000)).getChannelData(0);
    let maxDelta = Math.abs((data[0] ?? 0) - (data[data.length - 1] ?? 0));
    for (let i = 1; i < data.length; i += 1) {
      maxDelta = Math.max(maxDelta, Math.abs((data[i] ?? 0) - (data[i - 1] ?? 0)));
    }
    expect(maxDelta).toBeLessThanOrEqual(0.04);
  });

  it("ramps every synth voice envelope from 0 (>= 3ms attack) and back to 0 without pops", () => {
    const ctx = makeCtx("running");
    const out = { ctx, dest: ctx.createGain() };
    const { whiteNoise } = synth.createMusicNoiseBuffers(ctx);
    synth.playRhodesNote(out, [440, 1, 1.2, 0.06]);
    synth.playFeltPianoNote(out, whiteNoise, [330, 1, 1.2, 0.08]);
    synth.playPadVoice(out, [220, 1, 3.0, 0.05]);
    synth.playMarimbaNote(out, 523, 1, 0.09);
    synth.playSoftKick(out, 1, 0.2);
    synth.playSoftBrush(out, whiteNoise, 1);
    synth.playWarmSub(out, [110, 1, 0.8, 0.18]);
    const envs = ctx.gains.filter((g) => g.gain.ops.length > 0);
    expect(envs.length).toBeGreaterThanOrEqual(10);
    for (const { gain } of envs) {
      const [a, b] = gain.ops;
      const z = gain.ops.at(-1);
      expect([a?.[0], a?.[1], b?.[0], z?.[0], z?.[1]]).toEqual(["set", 0, "lin", "lin", 0]);
      expect((b?.[2] ?? 0) - (a?.[2] ?? 0)).toBeGreaterThanOrEqual(0.003 - 1e-9);
    }
  });
});

describe("MusicEngine lifecycle, crossfading, mood mix, clamp, and visibility", () => {
  it("lazily creates context on unlock, wires reverb+limiter, and plays all 5 tracks", () => {
    let created = 0;
    const h = makeHarness("suspended");
    const engine = music.createMusicEngine({
      createContext: () => ((created += 1), h.ctx),
      timers: h.timers,
      visibility: null,
      volume: 0.5,
    });
    expect(created).toBe(0);
    expect(engine.unlock()).toBe(true);
    expect([created, h.ctx.counts.res, h.ctx.counts.conv, h.ctx.counts.comp]).toEqual([1, 1, 1, 1]);
    expect(engine.getActiveTrackId()).toBe("terminal");
    for (const trackId of music.MUSIC_TRACK_IDS) {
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
    const engine = music.createMusicEngine({ ...opts, track: "auto", act: 1 });
    engine.unlock();
    const stateFilter = h.ctx.filters[0];
    const stateGain = h.ctx.gains[0];
    expect(stateFilter?.frequency.value).toBe(music.MUSIC_MOOD_MIX.normal.lpfHz);
    expect(h.ctx.gains[1]?.gain.value).toBeCloseTo(0.5 * synth.MUSIC_BUS_GAIN_SCALE);
    engine.setMood("flow");
    expect([stateFilter?.frequency.value, stateGain?.gain.value]).toEqual([8800, 1.18]);
    engine.setMood("minigame");
    expect([stateFilter?.frequency.value, stateGain?.gain.value]).toEqual([1150, 0.398]);
    const [firstTrackGain, vinylGain] = [h.ctx.gains[3], h.ctx.gains[4]];
    expect([vinylGain?.gain.ops[0]?.[1], h.ctx.filters.at(-1)?.type]).toEqual([0, "lowpass"]);
    expect(vinylGain?.gain.value).toBeLessThanOrEqual(0.02);
    engine.setAct(2);
    expect(engine.getActiveTrackId()).toBe("groove");
    expect(firstTrackGain?.gain.ops.some((o) => o[0] === "target")).toBe(true);
    h.flush();
    expect(firstTrackGain?.disconnected).toBe(true);
    engine.setAct(3);
    expect(engine.getActiveTrackId()).toBe("swarm");
    engine.dispose();
  });

  it("stops schedulers with zero timers when muted, volume is zero, or stopped", () => {
    const h = makeHarness("running");
    const opts = { createContext: () => h.ctx, timers: h.timers, visibility: null, volume: 0.6 };
    const engine = music.createMusicEngine(opts);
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
    const engine = music.createMusicEngine({ ...opts, track: "groove" });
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
    const { createMusicEngine } = music;
    expect(createMusicEngine({ createContext: () => null, visibility: null }).unlock()).toBe(false);
    const bad = (): never => {
      throw new Error("blocked");
    };
    expect(createMusicEngine({ createContext: bad, visibility: null }).unlock()).toBe(false);
  });
});
