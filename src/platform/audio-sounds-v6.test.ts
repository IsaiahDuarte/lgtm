import { describe, expect, it } from "vitest";
import { COMBO_LADDER_SEED_BASE, comboSnapSeed, playLgtmSnap } from "./audio-patches-core";
import * as juice from "./audio-patches-juice";
import { isV6SoundActionName, SOUND_PATCHES, V6_SOUND_PATCHES } from "./audio-sounds";
import type { V6SoundActionName } from "./audio-sounds";
import { SILENT } from "./audio-synth";
import type { SynthAudioContext, SynthAudioNode, SynthAudioParam, SynthPatch } from "./audio-synth";

const EXPECTED_V6_NAMES = (
  "comboTierUp comboBreak critDing oneShotChord jackpotRoll jackpotLand layoffBlitz vibeDrumroll " +
  "vibeWin vibeWarn vibeFire necromancerBounty wanderViral critPrimed mergeLord surgeFanfare " +
  "surgeAutoscale productHunt stanceSwitch rewriteReady rewriteSmash rewriteComplete stickerDrop " +
  "eraMorphSwell autopilotEngage autopilotTick autopilotEnd benchmarkReveal offlineSummary " +
  "finaleConverge"
).split(" ");
const V6_NAMES: readonly V6SoundActionName[] = EXPECTED_V6_NAMES.filter(isV6SoundActionName);
const EXPECTED_STINGS = (
  "autopilotEngage comboTierUp critDing jackpotLand layoffBlitz mergeLord oneShotChord " +
  "productHunt rewriteComplete stickerDrop surgeFanfare vibeWin"
).split(" ");

const SEEDS = [0, 1, 2, 3, 5, 10, 40, 999, 1000, 1003, -4, Number.NaN] as const;

interface ParamEvent {
  readonly value: number;
  readonly time: number;
}
type FakeParam = SynthAudioParam & { readonly events: ParamEvent[] };
interface SourceRecord {
  readonly kind: "osc" | "noise";
  readonly frequency: FakeParam | null;
  type: string;
  filtered: boolean;
  startedAt: number | null;
  stoppedAt: number | null;
}

function fakeParam(initial: number): FakeParam {
  const events: ParamEvent[] = [];
  const param: FakeParam = {
    value: initial,
    events,
    setValueAtTime(value, time) {
      events.push({ value, time });
      return param;
    },
    exponentialRampToValueAtTime(value, time) {
      events.push({ value, time });
      return param;
    },
  };
  return param;
}

function createHarness() {
  const sources: SourceRecord[] = [];
  const gains: FakeParam[] = [];
  const destination: SynthAudioNode = { connect: (d) => d };
  const record = (kind: SourceRecord["kind"], frequency: FakeParam | null): SourceRecord => {
    const entry: SourceRecord = {
      kind,
      frequency,
      type: "",
      filtered: false,
      startedAt: null,
      stoppedAt: null,
    };
    sources.push(entry);
    return entry;
  };
  const ctx: SynthAudioContext = {
    sampleRate: 8000,
    createGain() {
      const gain = fakeParam(1);
      gains.push(gain);
      return { gain, connect: (d) => d };
    },
    createOscillator() {
      const entry = record("osc", fakeParam(440));
      const frequency = entry.frequency ?? fakeParam(440);
      return {
        get type(): OscillatorType {
          return "sine";
        },
        set type(value: OscillatorType) {
          entry.type = value;
        },
        frequency,
        connect: (d) => {
          entry.filtered = typeof d === "object" && d !== null && "Q" in d;
          return d;
        },
        start: (when = 0) => (entry.startedAt = when),
        stop: (when = 0) => (entry.stoppedAt = when),
      };
    },
    createBiquadFilter: () => ({
      type: "lowpass",
      frequency: fakeParam(1000),
      Q: fakeParam(1),
      connect: (d) => d,
    }),
    createBuffer: (channels, length, sampleRate) => {
      const data = new Float32Array(length);
      return {
        duration: length / sampleRate,
        length,
        numberOfChannels: channels,
        sampleRate,
        getChannelData: () => data,
        copyFromChannel: () => undefined,
        copyToChannel: () => undefined,
      };
    },
    createBufferSource() {
      const entry = record("noise", null);
      return {
        buffer: null,
        loop: false,
        connect: (d) => d,
        start: (when = 0) => (entry.startedAt = when),
        stop: (when = 0) => (entry.stoppedAt = when),
      };
    },
  };
  return { ctx, destination, sources, gains };
}

/** Enveloped gains ramp SILENT -> peak -> SILENT; static (scaled) gains sit in (0, 1]. */
function expectZeroClickGain(gain: FakeParam, label: string): void {
  if (gain.events.length === 0) {
    expect(gain.value > 0 && gain.value <= 1, label).toBe(true);
    return;
  }
  expect(gain.events[0]?.value, label).toBe(SILENT);
  expect(gain.events[gain.events.length - 1]?.value, label).toBe(SILENT);
  expect(
    gain.events.every((e) => Number.isFinite(e.value) && e.value >= SILENT),
    label,
  ).toBe(true);
}

function run(patch: SynthPatch, seed: number, now = 3) {
  const harness = createHarness();
  patch(harness.ctx, harness.destination, now, seed);
  return harness;
}

function firstFrequency(source: SourceRecord | undefined): number {
  return source?.frequency?.events[0]?.value ?? 0;
}

describe("V6 sound registry", () => {
  it("registers exactly every V6 cue name on the sfx channel", () => {
    expect(Object.keys(V6_SOUND_PATCHES).sort()).toEqual([...EXPECTED_V6_NAMES].sort());
    expect(V6_NAMES).toHaveLength(30);
    for (const name of V6_NAMES) {
      expect(V6_SOUND_PATCHES[name].channel, name).toBe("sfx");
      expect(typeof V6_SOUND_PATCHES[name].patch, name).toBe("function");
      expect(isV6SoundActionName(name)).toBe(true);
      expect(Object.hasOwn(SOUND_PATCHES, name), name).toBe(false);
    }
    expect(isV6SoundActionName("HunkAccepted")).toBe(false);
    expect(isV6SoundActionName("toString")).toBe(false);
  });

  it("marks the spec's big stings and queue-once stings", () => {
    const stings = V6_NAMES.filter((name) => V6_SOUND_PATCHES[name].meta.sting !== undefined);
    expect(stings.sort()).toEqual(EXPECTED_STINGS.sort());
    const queued = V6_NAMES.filter((name) => V6_SOUND_PATCHES[name].meta.queue === true);
    expect(queued.sort()).toEqual(["jackpotLand", "rewriteComplete", "stickerDrop"]);
  });
});

describe("V6 procedural patches", () => {
  it("start and stop every node with zero-click SILENT-bounded exponential envelopes", () => {
    for (const name of V6_NAMES) {
      for (const seed of SEEDS) {
        const now = 5;
        const harness = run(V6_SOUND_PATCHES[name].patch, seed, now);
        const label = `${name}@${String(seed)}`;
        expect(harness.sources.length, label).toBeGreaterThan(0);
        for (const source of harness.sources) {
          expect(source.startedAt ?? -1, label).toBeGreaterThanOrEqual(now);
          expect(source.stoppedAt ?? -1, label).toBeGreaterThan(source.startedAt ?? 0);
        }
        for (const gain of harness.gains) expectZeroClickGain(gain, label);
      }
    }
  });

  it("low-passes every sawtooth and square voice (never harsh raw saws)", () => {
    for (const name of V6_NAMES) {
      const harness = run(V6_SOUND_PATCHES[name].patch, 3);
      for (const source of harness.sources) {
        if (source.type !== "sawtooth" && source.type !== "square") continue;
        expect(source.filtered, name).toBe(true);
      }
    }
  });

  it("is deterministic for identical seeds", () => {
    for (const name of V6_NAMES) {
      const a = run(V6_SOUND_PATCHES[name].patch, 7);
      const b = run(V6_SOUND_PATCHES[name].patch, 7);
      expect(a.sources.map(firstFrequency), name).toEqual(b.sources.map(firstFrequency));
    }
  });

  it("selects alternate variants with V6_ALT_SEED", () => {
    const alt = juice.V6_ALT_SEED;
    expect(run(juice.playCritDing, alt).sources.length).toBeGreaterThan(
      run(juice.playCritDing, 0).sources.length,
    );
    expect(run(V6_SOUND_PATCHES.stickerDrop.patch, alt).sources.length).toBeGreaterThan(
      run(V6_SOUND_PATCHES.stickerDrop.patch, 0).sources.length,
    );
    const eraEnd = (seed: number) =>
      Math.max(
        ...run(V6_SOUND_PATCHES.eraMorphSwell.patch, seed).sources.map((x) => x.stoppedAt ?? 0),
      );
    expect(eraEnd(alt)).toBeLessThan(eraEnd(0));
    expect(juice.seedValue(alt + 3)).toBe(3);
    expect(juice.isAltSeed(Number.NaN)).toBe(false);
  });

  it("adds the top-tier combo shimmer and the ×10 jackpot sub boom", () => {
    const noiseCount = (seed: number) =>
      run(juice.playComboTierUp, seed).sources.filter((s) => s.kind === "noise").length;
    expect(noiseCount(1)).toBe(0);
    expect(noiseCount(5)).toBe(1);
    const land = (seed: number) => run(juice.playJackpotLand, seed).sources.length;
    expect(land(10)).toBe(land(5) + 1);
  });

  it("schedules 8 decelerating reel ticks (60 → 230 ms) inside the 1.2 s reel", () => {
    const offsets = juice.JACKPOT_REEL_TICK_OFFSETS_SEC;
    expect(offsets).toHaveLength(8);
    const gaps = offsets.slice(1).map((offset, i) => offset - (offsets[i] ?? 0));
    expect(gaps[0]).toBeCloseTo(0.06, 5);
    expect(gaps[gaps.length - 1]).toBeCloseTo(0.23, 5);
    for (let i = 1; i < gaps.length; i += 1) expect(gaps[i]).toBeGreaterThan(gaps[i - 1] ?? 0);
    expect(offsets[offsets.length - 1]).toBeLessThan(juice.REEL_DURATION_SEC);
  });

  it("raises surge autoscale and rewrite smash pitch with their seeds", () => {
    const pitch = (patch: SynthPatch, seed: number) =>
      firstFrequency(run(patch, seed).sources.find((s) => s.kind === "osc"));
    const autoscale = V6_SOUND_PATCHES.surgeAutoscale.patch;
    expect(pitch(autoscale, 2)).toBeGreaterThan(pitch(autoscale, 1));
    expect(pitch(autoscale, 3)).toBeGreaterThan(pitch(autoscale, 2));
    const smash = V6_SOUND_PATCHES.rewriteSmash.patch;
    expect(pitch(smash, 4)).toBeGreaterThan(pitch(smash, 1));
  });
});

describe("playLgtmSnap combo pitch ladder", () => {
  const snapPitch = (seed: number) => firstFrequency(run(playLgtmSnap, seed).sources[0]);

  it("rises monotonically up to +5 semitones at ×5 combo and clamps beyond", () => {
    let previous = 0;
    for (let step = 0; step <= 40; step += 1) {
      const pitch = snapPitch(comboSnapSeed(step));
      expect(pitch, `step ${String(step)}`).toBeGreaterThan(previous);
      previous = pitch;
    }
    expect(snapPitch(comboSnapSeed(40)) / snapPitch(comboSnapSeed(0))).toBeCloseTo(2 ** (5 / 12));
    expect(snapPitch(comboSnapSeed(400))).toBe(snapPitch(comboSnapSeed(40)));
    expect(comboSnapSeed(-3)).toBe(COMBO_LADDER_SEED_BASE);
    expect(comboSnapSeed(Number.NaN)).toBe(COMBO_LADDER_SEED_BASE);
  });

  it("adds the quiet octave overtone above ×3 and keeps the legacy variation path", () => {
    const count = (seed: number) => run(playLgtmSnap, seed).sources.length;
    expect(count(comboSnapSeed(20))).toBe(count(comboSnapSeed(19)) + 1);
    expect(snapPitch(19)).not.toBe(snapPitch(97));
  });
});
