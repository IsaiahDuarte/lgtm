import { describe, expect, it } from "vitest";
import type { DomainEvent } from "./core/events";
import { createInitialState } from "./core/state";
import type { GameState } from "./core/state";
import { arr, dollars, lessons, seconds, users, xp } from "./core/units";
import { createSoundDispatcher, CUE_MIN_GAP_MS, soundKeyFor, TIER_HAPTIC_MS } from "./main-sound";
import type { SoundPlayer } from "./main-sound";
import type { SoundChannel, SoundPatch } from "./platform/audio-engine";
import { decodeTierThockSeed, tierThockSeed } from "./platform/audio-patches-core";
import * as s from "./platform/audio-sounds";
import type { SynthAudioContext, SynthAudioParam } from "./platform/audio-synth";

type Route = readonly [DomainEvent, SoundChannel, SoundPatch];

function recorder() {
  const calls: { ch: SoundChannel; patch: SoundPatch; seed: number }[] = [];
  const player: SoundPlayer = {
    play: (ch, patch, seed = 0) => (calls.push({ ch, patch, seed }), true),
  };
  return { player, calls };
}

const CH = { challengeId: "c1", kind: "prompt_sprint" as const, title: "Sprint" };
const rx = (e: DomainEvent, p: SoundPatch): Route => [e, "sfx", p];
const STREAM: DomainEvent = {
  type: "HunkStreamed",
  hunkId: "h1",
  ticketId: "t_01_button",
  lineCount: 4,
};
const ACCEPT: DomainEvent = {
  type: "HunkAccepted",
  hunkId: "h1",
  viaLgtm: true,
  hadBug: false,
  bountyDollars: dollars(5),
};
const INC_EVENT = {
  kind: "incident" as const,
  id: "i1",
  bugId: "b1",
  ticketId: "t_01_button",
  bugType: "off_by_one" as const,
  severity: "critical" as const,
  errorCode: "500",
  startedAtSec: seconds(10),
  elapsedSec: seconds(0),
  logLines: [],
  matchedCount: 0,
  requiredMatches: 3,
  phase: "triage" as const,
};

const d = dollars;
const x = xp;
const sec = seconds;
const buildRoutes = (): readonly Route[] => [
  [STREAM, "keyboard", s.playKeyClack],
  rx(ACCEPT, s.playLgtmSnap),
  rx({ type: "CommitLanded", hash: "a", message: "f", ticketId: "t_01_button" }, s.playCommitStamp),
  rx(
    { type: "BugCaught", hunkId: "h1", bugType: "off_by_one", source: "review", xpEarned: x(10) },
    s.playEagleEyeChime,
  ),
  rx({ type: "ReviewCompletedClean", hunkId: "h1", xpEarned: x(4) }, s.playReviewClean),
  rx({ type: "ReviewLineMiss", hunkId: "h1", lineIndex: 2 }, s.playReviewMiss),
  rx(
    {
      type: "TicketShipped",
      ticketId: "t_01_button",
      prId: "p1",
      usersGained: users(10),
      arrGained: arr(100),
      escapedBugCount: 0,
    },
    s.playDeployWhoosh,
  ),
  rx(
    { type: "PrBounced", prId: "p1", bugType: "off_by_one", caughtBy: "ci", isFlaky: false },
    s.playPrBounce,
  ),
  rx(
    {
      type: "IncidentTriggered",
      incidentId: "i1",
      bugType: "off_by_one",
      severity: "critical",
      errorCode: "500",
    },
    s.playIncidentPage,
  ),
  rx(
    {
      type: "IncidentResolved",
      incidentId: "i1",
      resolution: "hotfix",
      tier: "S",
      lessonsEarned: lessons(1),
      xpEarned: x(15),
    },
    s.playIncidentResolved,
  ),
  rx({ type: "FlowStateActivated", durationSec: sec(20) }, s.playFlowSwell),
  rx({ type: "GoldenPromptSpawned", eventId: "g1" }, s.playGoldenSpawned),
  rx({ type: "GoldenPromptActivated", eventId: "g1", durationSec: sec(15) }, s.playGoldenChime),
  rx(
    { type: "UpgradePurchased", category: "tools", upgradeId: "t", newLevel: 1 },
    s.playUpgradeBuy,
  ),
  rx(
    {
      ...CH,
      type: "ChallengeStarted",
      durationSec: sec(30),
      target: 5,
      rewardDollars: d(50),
      rewardXp: x(10),
    },
    s.playChallengeStarted,
  ),
  rx(
    { ...CH, type: "ChallengeCompleted", rewardDollars: d(50), rewardXp: x(10) },
    s.playChallengeCompleted,
  ),
  rx({ ...CH, type: "ChallengeFailed" }, s.playChallengeFailed),
  rx({ type: "ActAdvanced", from: 1, to: 1, careerLevel: "junior" }, s.playActPromoted),
  rx({ type: "BossStarted", bossId: "b", target: 4, durationSec: sec(45) }, s.playBossStarted),
  rx({ type: "MergeConflictTriggered", laneA: 0, laneB: 1, resolved: false }, s.playMergeConflict),
  rx({ type: "MergeConflictTriggered", laneA: 0, laneB: 1, resolved: true }, s.playMergeResolved),
  rx({ type: "SquawkBannerShown", bannerId: "b1", channelId: "dm:dana" }, s.playSquawkBloop),
];

function synthSpy() {
  const oscs: { readonly freq: number; readonly start: number }[] = [];
  const noises: number[] = [];
  const param = (): SynthAudioParam => {
    const p: SynthAudioParam = {
      value: 0,
      setValueAtTime: (v) => ((p.value = v), p),
      exponentialRampToValueAtTime: () => p,
    };
    return p;
  };
  const noop = () => undefined;
  const connect = <T>(d: T): T => d;
  const ctx: SynthAudioContext = {
    sampleRate: 44_100,
    createGain: () => ({ gain: param(), connect }),
    createBiquadFilter: () => ({ type: "lowpass", frequency: param(), Q: param(), connect }),
    createOscillator() {
      const f = param();
      return {
        type: "sine",
        frequency: f,
        connect,
        start: (w = 0) => oscs.push({ freq: f.value, start: w }),
        stop: noop,
      };
    },
    createBuffer: (ch, len, sr) => ({
      duration: len / sr,
      length: len,
      numberOfChannels: ch,
      sampleRate: sr,
      getChannelData: () => new Float32Array(len),
      copyFromChannel: noop,
      copyToChannel: noop,
    }),
    createBufferSource: () => ({
      buffer: null,
      loop: false,
      connect,
      start: (w = 0) => noises.push(w),
      stop: noop,
    }),
  };
  return { ctx, dest: { connect }, oscs, noises };
}

describe("main-sound routing", () => {
  it("routes every dedicated event to its expected channel, patch, and monotonic seed", () => {
    const state = createInitialState(1);
    const { player, calls } = recorder();
    let now = 1000;
    const dispatch = createSoundDispatcher(player, { nowMs: () => now });
    for (const [event, ch, patch] of buildRoutes()) {
      now += 1000;
      const before = calls.length;
      dispatch(event, state);
      expect(calls.length, event.type).toBe(before + 1);
      expect(calls.at(-1)?.ch, event.type).toBe(ch);
      expect(calls.at(-1)?.patch, event.type).toBe(patch);
    }
    expect(calls[0]?.seed).toBe(tierThockSeed(0, 1));
    expect(calls.slice(1).map((c) => c.seed)).toEqual(calls.slice(1).map((_, i) => i + 2));
  });

  it("maps BossCompleted, throttles rapid cues, and silences incident banners & no-op events", () => {
    const b = {
      type: "BossCompleted" as const,
      bossId: "b1",
      rewardDollars: dollars(100),
      rewardXp: xp(50),
      rewardLessons: lessons(2),
      collectibleId: null,
    };
    expect([soundKeyFor({ ...b, victory: true }), soundKeyFor({ ...b, victory: false })]).toEqual([
      "ChallengeCompleted",
      "ChallengeFailed",
    ]);
    expect(soundKeyFor({ type: "JobHopCompleted", hopNumber: 1, perkId: "p" })).toBe(
      "JobHopCompleted",
    );
    const state = createInitialState(2);
    const { player, calls } = recorder();
    let now = 500;
    const dispatch = createSoundDispatcher(player, { nowMs: () => now });
    dispatch(STREAM, state);
    now += 15;
    dispatch(STREAM, state);
    dispatch(ACCEPT, state);
    now += 20;
    dispatch(ACCEPT, state);
    now += CUE_MIN_GAP_MS.HunkStreamed ?? 45;
    dispatch(STREAM, state);
    const inc: GameState = { ...state, events: { ...state.events, activeEvent: INC_EVENT } };
    dispatch({ type: "SquawkBannerShown", bannerId: "b1", channelId: "incidents" }, inc);
    dispatch({ type: "TipDismissed", tipId: "t" }, state);
    dispatch({ type: "ActAdvanced", from: 2, to: 3, careerLevel: "senior" }, state);
    expect(calls).toHaveLength(3);
  });

  it("routes ReviewLineChecked with rising reviewedLines seed and 35ms throttle", () => {
    const state = createInitialState(4);
    const { player, calls } = recorder();
    let now = 1000;
    const dispatch = createSoundDispatcher(player, { nowMs: () => now });
    for (const [dt, n] of [
      [0, 1],
      [20, 2],
      [(CUE_MIN_GAP_MS.ReviewLineChecked ?? 35) - 20, 2],
      [40, 3],
    ] as const) {
      now += dt;
      dispatch({ type: "ReviewLineChecked", hunkId: "h1", reviewedLines: n, totalLines: 5 }, state);
    }
    expect(calls.map((c) => c.seed)).toEqual([1, 2, 3]);
    expect(calls.every((c) => c.patch === s.playReviewLineChecked)).toBe(true);
  });
});

describe("V7 tier-seeded thock audio & haptics (§5.5)", () => {
  it("seeds playKeyClack by tier rank 0..4, fires tier haptics, and caps Flagship at 3 voices", () => {
    const base = createInitialState(1);
    const { player, calls } = recorder();
    const vibs: number[] = [];
    let now = 1000;
    const dispatch = createSoundDispatcher(player, {
      nowMs: () => now,
      haptics: { pulse: () => undefined, isEnabled: () => true },
      vibrate: (ms) => vibs.push(ms),
    });
    const tiers = ["tab-complete", "quill-chat", "quill-agent", "quill-3-reasoning", "quill-swarm"];
    tiers.forEach((modelId, rank) => {
      now += 1500;
      const st: GameState = { ...base, model: { ...base.model, activeModelId: modelId } };
      dispatch({ ...STREAM, hunkId: `h-${modelId}` }, st);
      expect(calls.at(-1)?.patch).toBe(s.playKeyClack);
      expect(decodeTierThockSeed(calls.at(-1)?.seed ?? 0).rank).toBe(rank);
    });
    expect(vibs).toEqual([...TIER_HAPTIC_MS]);
    const starter = synthSpy();
    s.playKeyClack(starter.ctx, starter.dest, 1, tierThockSeed(0, 1));
    expect([starter.oscs.length, starter.noises.length]).toEqual([0, 1]);
    const bodies = [1, 2, 3].map((r) => {
      const spy = synthSpy();
      s.playKeyClack(spy.ctx, spy.dest, 1, tierThockSeed(r, 1));
      return spy.oscs[0]?.freq ?? 0;
    });
    expect(bodies[0]).toBeGreaterThan(bodies[1] ?? 0);
    expect(bodies[1]).toBeGreaterThan(bodies[2] ?? 0);
    const flagship = synthSpy();
    s.playKeyClack(flagship.ctx, flagship.dest, 1, tierThockSeed(4, 1));
    expect(flagship.oscs).toHaveLength(3);
    expect((flagship.oscs[1]?.start ?? 0) - (flagship.oscs[0]?.start ?? 0)).toBeCloseTo(0.018);
    const swarm: GameState = { ...base, model: { ...base.model, activeModelId: "quill-swarm" } };
    const burst = recorder();
    const bd = createSoundDispatcher(burst.player, { nowMs: () => 5000 });
    for (let i = 0; i < 8; i += 1) bd({ ...STREAM, hunkId: `h-${String(i)}` }, swarm);
    expect(burst.calls).toHaveLength(1);
  });
});
