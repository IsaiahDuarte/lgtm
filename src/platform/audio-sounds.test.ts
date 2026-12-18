import { describe, expect, it } from "vitest";
import type { DomainEvent } from "../core/events";
import * as sounds from "./audio-sounds";
import { SOUND_PATCHES, variationUnit } from "./audio-sounds";
import type {
  SoundActionName,
  SoundCue,
  SoundKey,
  SynthAudioContext,
  SynthAudioNode,
  SynthPatch,
} from "./audio-sounds";
import { SILENT } from "./audio-synth";
import type { SynthAudioParam } from "./audio-synth";

const EVENT_KEYS = [
  "HunkStreamed",
  "HunkAccepted",
  "CommitLanded",
  "BugCaught",
  "ReviewCompletedClean",
  "ReviewLineChecked",
  "ReviewLineMiss",
  "TicketShipped",
  "PrBounced",
  "IncidentTriggered",
  "IncidentResolved",
  "FlowStateActivated",
  "GoldenPromptSpawned",
  "GoldenPromptActivated",
  "UpgradePurchased",
  "ChallengeStarted",
  "ChallengeCompleted",
  "ChallengeFailed",
  "ActAdvanced",
  "BossStarted",
  "MergeConflictTriggered",
  "SquawkBannerShown",
] as const satisfies readonly DomainEvent["type"][];

const ACTION_KEYS = [
  "keyClack",
  "uiTap",
  "mergeConflictResolved",
] as const satisfies readonly SoundActionName[];

const ALL_PATCHES: readonly (readonly [string, SynthPatch])[] = [
  ["KeyClack", sounds.playKeyClack],
  ["HunkStreamClack", sounds.playHunkStreamClack],
  ["LgtmSnap", sounds.playLgtmSnap],
  ["CommitStamp", sounds.playCommitStamp],
  ["EagleEyeChime", sounds.playEagleEyeChime],
  ["DeployWhoosh", sounds.playDeployWhoosh],
  ["PrBounce", sounds.playPrBounce],
  ["IncidentPage", sounds.playIncidentPage],
  ["FlowSwell", sounds.playFlowSwell],
  ["GoldenChime", sounds.playGoldenChime],
  ["UpgradeBuy", sounds.playUpgradeBuy],
  ["UiTap", sounds.playUiTap],
  ["ReviewClean", sounds.playReviewClean],
  ["ReviewLineChecked", sounds.playReviewLineChecked],
  ["ReviewMiss", sounds.playReviewMiss],
  ["IncidentResolved", sounds.playIncidentResolved],
  ["ChallengeStarted", sounds.playChallengeStarted],
  ["ChallengeCompleted", sounds.playChallengeCompleted],
  ["ChallengeFailed", sounds.playChallengeFailed],
  ["ActPromoted", sounds.playActPromoted],
  ["BossStarted", sounds.playBossStarted],
  ["MergeConflict", sounds.playMergeConflict],
  ["MergeResolved", sounds.playMergeResolved],
  ["SquawkBloop", sounds.playSquawkBloop],
  ["GoldenSpawned", sounds.playGoldenSpawned],
];

interface ParamEvent {
  readonly value: number;
  readonly time: number;
}

interface SourceRecord {
  readonly kind: "osc" | "noise";
  startedAt: number | null;
  stoppedAt: number | null;
  firstFrequency: number | null;
}

function createFakeParam(initial = 0): SynthAudioParam & { readonly events: ParamEvent[] } {
  const events: ParamEvent[] = [];
  const param: SynthAudioParam & { readonly events: ParamEvent[] } = {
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

function createFakeSynthHarness() {
  const sources: SourceRecord[] = [];
  const gainEvents: ParamEvent[][] = [];
  let bufferCreations = 0;
  const destination: SynthAudioNode = { connect: (dest) => dest };

  const ctx: SynthAudioContext = {
    sampleRate: 44_100,
    createGain() {
      const gain = createFakeParam(1);
      gainEvents.push(gain.events);
      return { gain, connect: (dest) => dest };
    },
    createOscillator() {
      const frequency = createFakeParam(440);
      const record: SourceRecord = {
        kind: "osc",
        startedAt: null,
        stoppedAt: null,
        firstFrequency: null,
      };
      sources.push(record);
      return {
        type: "sine",
        frequency,
        connect: (dest) => dest,
        start(when = 0) {
          record.startedAt = when;
          record.firstFrequency = frequency.events[0]?.value ?? null;
        },
        stop(when = 0) {
          record.stoppedAt = when;
        },
      };
    },
    createBiquadFilter() {
      return {
        type: "lowpass",
        frequency: createFakeParam(1000),
        Q: createFakeParam(1),
        connect: (d) => d,
      };
    },
    createBuffer(channels, length, sampleRate): AudioBuffer {
      bufferCreations += 1;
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
      const record: SourceRecord = {
        kind: "noise",
        startedAt: null,
        stoppedAt: null,
        firstFrequency: null,
      };
      sources.push(record);
      return {
        buffer: null,
        loop: false,
        connect: (d) => d,
        start(when = 0) {
          record.startedAt = when;
        },
        stop(when = 0) {
          record.stoppedAt = when;
        },
      };
    },
  };

  return {
    ctx,
    destination,
    sources,
    gainEvents,
    get bufferCreations() {
      return bufferCreations;
    },
  };
}

function cueFor(key: SoundKey): SoundCue | undefined {
  return SOUND_PATCHES[key];
}

describe("SOUND_PATCHES", () => {
  it("maps every expected event and action to a playable cue", () => {
    for (const key of [...EVENT_KEYS, ...ACTION_KEYS]) {
      const cue = cueFor(key);
      expect(cue, key).toBeDefined();
      expect(typeof cue?.patch).toBe("function");
    }
  });

  it("only contains known keys with valid channels", () => {
    const known: readonly string[] = [...EVENT_KEYS, ...ACTION_KEYS];
    for (const [key, cue] of Object.entries(SOUND_PATCHES)) {
      expect(known).toContain(key);
      expect(["keyboard", "sfx"]).toContain(cue.channel);
    }
  });

  it("routes keyboard vs sfx channels and keeps distinct cues separate", () => {
    expect(cueFor("HunkStreamed")?.channel).toBe("keyboard");
    expect(cueFor("keyClack")?.channel).toBe("keyboard");
    expect(cueFor("IncidentTriggered")?.channel).toBe("sfx");
    expect(cueFor("GoldenPromptSpawned")?.patch).not.toBe(cueFor("GoldenPromptActivated")?.patch);
    expect(cueFor("MergeConflictTriggered")?.patch).not.toBe(
      cueFor("mergeConflictResolved")?.patch,
    );
    expect(cueFor("BossStarted")?.patch).not.toBe(cueFor("IncidentTriggered")?.patch);
    expect(cueFor("TipDismissed")).toBeUndefined();
    expect(cueFor("SquawkMessagePosted")).toBeUndefined();
  });
});

describe("procedural sound patches", () => {
  it("starts, ramps back to silence, and stops every scheduled node cleanly", () => {
    for (const [name, patch] of ALL_PATCHES) {
      const harness = createFakeSynthHarness();
      const now = 5;
      patch(harness.ctx, harness.destination, now, 11);

      expect(harness.sources.length, name).toBeGreaterThan(0);
      for (const source of harness.sources) {
        expect(source.startedAt ?? -1, name).toBeGreaterThanOrEqual(now);
        expect(source.stoppedAt ?? -1, name).toBeGreaterThan(source.startedAt ?? 0);
      }
      expect(harness.gainEvents.length, name).toBeGreaterThan(0);
      for (const events of harness.gainEvents) {
        expect(events[0]?.value, name).toBe(SILENT);
        expect(events[events.length - 1]?.value, name).toBe(SILENT);
      }
    }
  });

  it("is deterministic for identical seeds, varies across seeds, and caches noise per context", () => {
    const runA = createFakeSynthHarness();
    const runB = createFakeSynthHarness();
    const runC = createFakeSynthHarness();

    sounds.playLgtmSnap(runA.ctx, runA.destination, 2, 19);
    sounds.playLgtmSnap(runB.ctx, runB.destination, 2, 19);
    sounds.playLgtmSnap(runC.ctx, runC.destination, 2, 97);
    expect(runA.sources).toEqual(runB.sources);
    expect(runA.sources).not.toEqual(runC.sources);

    sounds.playKeyClack(runA.ctx, runA.destination, 3, 1);
    sounds.playDeployWhoosh(runA.ctx, runA.destination, 4, 2);
    expect(runA.bufferCreations).toBe(1);
  });

  it("rises smoothly in pitch across reviewedLines steps 1..5 for playReviewLineChecked", () => {
    const freqs: number[] = [];
    for (let step = 1; step <= 5; step += 1) {
      const harness = createFakeSynthHarness();
      sounds.playReviewLineChecked(harness.ctx, harness.destination, 1, step);
      const firstOsc = harness.sources.find((source) => source.kind === "osc");
      expect(firstOsc?.firstFrequency).not.toBeNull();
      freqs.push(firstOsc?.firstFrequency ?? 0);
    }
    for (let i = 1; i < freqs.length; i += 1) {
      expect(freqs[i]).toBeGreaterThan(freqs[i - 1] ?? 0);
    }
  });
});

describe("variationUnit", () => {
  it("is deterministic, bounded in [0, 1), varies across seeds/salts, and handles non-finite seeds", () => {
    for (let seed = -50; seed < 500; seed += 7) {
      const value = variationUnit(seed);
      expect(value).toBe(variationUnit(seed));
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
    const values = new Set(Array.from({ length: 64 }, (_, seed) => variationUnit(seed)));
    expect(values.size).toBeGreaterThan(60);
    expect(variationUnit(3, 1)).not.toBe(variationUnit(3, 2));
    expect(variationUnit(Number.NaN)).toBe(variationUnit(0));
    expect(variationUnit(Number.POSITIVE_INFINITY)).toBe(variationUnit(0));
  });
});
