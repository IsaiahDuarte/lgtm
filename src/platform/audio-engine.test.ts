import { describe, expect, it } from "vitest";
import { createAudioEngine, createAudioEngineWithFactory } from "./audio-engine";
import type {
  AudioCompressorLike,
  AudioContextLike,
  AudioGainLike,
  AudioMasterFilterLike,
  ExtendedAudioContextState,
  SoundPatch,
} from "./audio-engine";

interface FakeGain extends AudioGainLike {
  readonly id: string;
  connectedTo: unknown;
}

interface FakeAudioContext extends AudioContextLike<FakeGain> {
  readonly gains: FakeGain[];
  resumedCount: number;
  closedCount: number;
  state: ExtendedAudioContextState;
  currentTime: number;
}

function createFakeAudioContext(
  initialState: ExtendedAudioContextState = "suspended",
): FakeAudioContext {
  const gains: FakeGain[] = [];
  const ctx: FakeAudioContext = {
    currentTime: 12.5,
    state: initialState,
    destination: { kind: "speakers" },
    gains,
    resumedCount: 0,
    closedCount: 0,
    createGain(): FakeGain {
      const gainNode: FakeGain = {
        id: `gain-${String(gains.length)}`,
        gain: { value: 1 },
        connectedTo: null,
        connect(dest: unknown): unknown {
          gainNode.connectedTo = dest;
          return dest;
        },
      };
      gains.push(gainNode);
      return gainNode;
    },
    resume(): Promise<void> {
      ctx.resumedCount += 1;
      ctx.state = "running";
      return Promise.resolve();
    },
    close(): Promise<void> {
      ctx.closedCount += 1;
      ctx.state = "closed";
      return Promise.resolve();
    },
  };
  return ctx;
}

describe("platform WebAudio engine", () => {
  it("lazily initializes AudioContext on unlock/play and routes keyboard vs sfx gains", () => {
    let createdCount = 0;
    const fakeCtx = createFakeAudioContext("suspended");
    const engine = createAudioEngineWithFactory<FakeGain, FakeAudioContext>(
      () => {
        createdCount += 1;
        return fakeCtx;
      },
      { keyboardVolume: 0.6, sfxVolume: 0.9 },
    );

    expect(createdCount).toBe(0);
    expect(engine.unlock()).toBe(true);
    expect(createdCount).toBe(1);
    expect(fakeCtx.resumedCount).toBe(1);
    expect(fakeCtx.gains).toHaveLength(2);
    expect(fakeCtx.gains[0]?.gain.value).toBe(0.6);
    expect(fakeCtx.gains[1]?.gain.value).toBe(0.9);
    expect(fakeCtx.gains[0]?.connectedTo).toBe(fakeCtx.destination);
    expect(fakeCtx.gains[1]?.connectedTo).toBe(fakeCtx.destination);

    const invocations: { gainId: string; now: number; seed: number }[] = [];
    const okKeyboard = engine.play(
      "keyboard",
      (_ctx, dest, now, seed) => {
        invocations.push({ gainId: dest.id, now, seed });
      },
      7,
    );
    const okSfx = engine.play(
      "sfx",
      (_ctx, dest, now, seed) => {
        invocations.push({ gainId: dest.id, now, seed });
      },
      42,
    );

    expect(okKeyboard).toBe(true);
    expect(okSfx).toBe(true);
    expect(invocations).toEqual([
      { gainId: "gain-0", now: 12.5, seed: 7 },
      { gainId: "gain-1", now: 12.5, seed: 42 },
    ]);

    fakeCtx.state = "interrupted";
    expect(engine.play("sfx", () => undefined)).toBe(true);
    expect(fakeCtx.resumedCount).toBe(2);

    engine.dispose();
    expect(fakeCtx.closedCount).toBe(1);
  });

  it("clamps volume sliders, handles mute/unmute, and skips playback at zero volume", () => {
    const fakeCtx = createFakeAudioContext("running");
    const engine = createAudioEngineWithFactory(() => fakeCtx);
    engine.unlock();

    engine.setVolumes({ keyboardVolume: 1.8, sfxVolume: -0.5 });
    expect(engine.getVolumes()).toEqual({ keyboardVolume: 1, sfxVolume: 0 });
    expect(fakeCtx.gains[0]?.gain.value).toBe(1);
    expect(fakeCtx.gains[1]?.gain.value).toBe(0);

    let sfxRan = false;
    expect(
      engine.play("sfx", () => {
        sfxRan = true;
      }),
    ).toBe(false);
    expect(sfxRan).toBe(false);

    engine.setMuted(true);
    expect(engine.isMuted()).toBe(true);
    expect(fakeCtx.gains[0]?.gain.value).toBe(0);
    expect(engine.play("keyboard", () => undefined)).toBe(false);

    engine.setMuted(false);
    expect(fakeCtx.gains[0]?.gain.value).toBe(1);
    expect(engine.play("keyboard", () => undefined)).toBe(true);
  });

  it("degrades gracefully when WebAudio is unavailable or a sound patch throws", () => {
    const missing = createAudioEngine();
    expect(missing.unlock()).toBe(false);
    const noopPatch: SoundPatch = () => undefined;
    expect(missing.play("sfx", noopPatch, 1)).toBe(false);

    const throwingFactory = createAudioEngine({
      createContext: () => {
        throw new Error("AudioContext blocked");
      },
    });
    expect(throwingFactory.unlock()).toBe(false);

    const fakeCtx = createFakeAudioContext("running");
    const resilient = createAudioEngineWithFactory(() => fakeCtx);
    const played = resilient.play("sfx", () => {
      throw new Error("bad synth node");
    });
    expect(played).toBe(false);
  });

  it("inserts warm high-shelf filter and soft limiter when the context supports them", () => {
    const base = createFakeAudioContext("running");
    const filters: (AudioMasterFilterLike & { connectedTo: unknown })[] = [];
    const compressors: (AudioCompressorLike & { connectedTo: unknown })[] = [];

    const richCtx: FakeAudioContext = {
      ...base,
      createBiquadFilter() {
        const node: AudioMasterFilterLike & { connectedTo: unknown } = {
          type: "lowpass",
          frequency: { value: 350 },
          gain: { value: 0 },
          connectedTo: null,
          connect(dest: unknown): unknown {
            node.connectedTo = dest;
            return dest;
          },
        };
        filters.push(node);
        return node;
      },
      createDynamicsCompressor() {
        const node: AudioCompressorLike & { connectedTo: unknown } = {
          threshold: { value: -24 },
          knee: { value: 30 },
          ratio: { value: 12 },
          attack: { value: 0.003 },
          release: { value: 0.25 },
          connectedTo: null,
          connect(dest: unknown): unknown {
            node.connectedTo = dest;
            return dest;
          },
        };
        compressors.push(node);
        return node;
      },
    };

    const engine = createAudioEngineWithFactory(() => richCtx);
    expect(engine.unlock()).toBe(true);
    expect(filters).toHaveLength(1);
    expect(compressors).toHaveLength(1);

    const warmth = filters[0];
    const limiter = compressors[0];
    expect(warmth?.type).toBe("highshelf");
    expect(warmth?.frequency.value).toBe(10_500);
    expect(warmth?.gain.value).toBeLessThan(0);
    expect(warmth?.connectedTo).toBe(limiter);
    expect(limiter?.threshold.value).toBe(-10);
    expect(limiter?.ratio.value).toBe(6);
    expect(limiter?.connectedTo).toBe(richCtx.destination);
    expect(richCtx.gains[0]?.connectedTo).toBe(warmth);
    expect(richCtx.gains[1]?.connectedTo).toBe(warmth);
  });

  it("falls back directly to destination if master bus node creation throws", () => {
    const base = createFakeAudioContext("running");
    const brokenMasterCtx: FakeAudioContext = {
      ...base,
      createDynamicsCompressor() {
        throw new Error("compressor unsupported");
      },
    };
    const engine = createAudioEngineWithFactory(() => brokenMasterCtx);
    expect(engine.unlock()).toBe(true);
    expect(brokenMasterCtx.gains[0]?.connectedTo).toBe(brokenMasterCtx.destination);
    expect(brokenMasterCtx.gains[1]?.connectedTo).toBe(brokenMasterCtx.destination);
  });
});
