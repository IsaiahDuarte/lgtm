import { describe, expect, it } from "vitest";
import type { DomainEvent } from "./core/events";
import { createInitialState } from "./core/state";
import type { GameState } from "./core/state";
import { arr, dollars, lessons, seconds, users, xp } from "./core/units";
import { createSoundDispatcher, CUE_MIN_GAP_MS, soundKeyFor } from "./main-sound";
import type { SoundPlayer } from "./main-sound";
import type { SoundChannel, SoundPatch } from "./platform/audio-engine";
import * as sounds from "./platform/audio-sounds";

interface PlayedCall {
  readonly channel: SoundChannel;
  readonly patch: SoundPatch;
  readonly seed: number;
}

function createRecordingPlayer(): { readonly player: SoundPlayer; readonly calls: PlayedCall[] } {
  const calls: PlayedCall[] = [];
  const player: SoundPlayer = {
    play(channel, patch, variationSeed = 0) {
      calls.push({ channel, patch, seed: variationSeed });
      return true;
    },
  };
  return { player, calls };
}

function stateWithActiveIncident(): GameState {
  const base = createInitialState(7);
  return {
    ...base,
    events: {
      ...base.events,
      activeEvent: {
        kind: "incident",
        id: "inc-1",
        bugId: "bug-1",
        ticketId: "t_01_button",
        bugType: "off_by_one",
        severity: "critical",
        errorCode: "ERR_500",
        startedAtSec: seconds(10),
        elapsedSec: seconds(0),
        logLines: [],
        matchedCount: 0,
        requiredMatches: 3,
        phase: "triage",
      },
    },
  };
}

const ROUTING_CASES: readonly (readonly [DomainEvent, SoundChannel, SoundPatch])[] = [
  [
    { type: "HunkStreamed", hunkId: "h1", ticketId: "t_01_button", lineCount: 4 },
    "keyboard",
    sounds.playHunkStreamClack,
  ],
  [
    { type: "HunkAccepted", hunkId: "h1", viaLgtm: true, hadBug: false, bountyDollars: dollars(5) },
    "sfx",
    sounds.playLgtmSnap,
  ],
  [
    { type: "CommitLanded", hash: "abc1234", message: "feat", ticketId: "t_01_button" },
    "sfx",
    sounds.playCommitStamp,
  ],
  [
    { type: "BugCaught", hunkId: "h1", bugType: "off_by_one", source: "review", xpEarned: xp(10) },
    "sfx",
    sounds.playEagleEyeChime,
  ],
  [{ type: "ReviewCompletedClean", hunkId: "h1", xpEarned: xp(4) }, "sfx", sounds.playReviewClean],
  [{ type: "ReviewLineMiss", hunkId: "h1", lineIndex: 2 }, "sfx", sounds.playReviewMiss],
  [
    {
      type: "TicketShipped",
      ticketId: "t_01_button",
      prId: "pr-1",
      usersGained: users(10),
      arrGained: arr(100),
      escapedBugCount: 0,
    },
    "sfx",
    sounds.playDeployWhoosh,
  ],
  [
    { type: "PrBounced", prId: "pr-1", bugType: "off_by_one", caughtBy: "ci", isFlaky: false },
    "sfx",
    sounds.playPrBounce,
  ],
  [
    {
      type: "IncidentTriggered",
      incidentId: "inc-1",
      bugType: "off_by_one",
      severity: "critical",
      errorCode: "500",
    },
    "sfx",
    sounds.playIncidentPage,
  ],
  [
    {
      type: "IncidentResolved",
      incidentId: "inc-1",
      resolution: "hotfix",
      tier: "S",
      lessonsEarned: lessons(1),
      xpEarned: xp(15),
    },
    "sfx",
    sounds.playIncidentResolved,
  ],
  [{ type: "FlowStateActivated", durationSec: seconds(20) }, "sfx", sounds.playFlowSwell],
  [{ type: "GoldenPromptSpawned", eventId: "gp-1" }, "sfx", sounds.playGoldenSpawned],
  [
    { type: "GoldenPromptActivated", eventId: "gp-1", durationSec: seconds(15) },
    "sfx",
    sounds.playGoldenChime,
  ],
  [
    { type: "UpgradePurchased", category: "tools", upgradeId: "t_linter", newLevel: 1 },
    "sfx",
    sounds.playUpgradeBuy,
  ],
  [
    {
      type: "ChallengeStarted",
      challengeId: "c1",
      kind: "prompt_sprint",
      title: "Sprint",
      durationSec: seconds(30),
      target: 5,
      rewardDollars: dollars(50),
      rewardXp: xp(10),
    },
    "sfx",
    sounds.playChallengeStarted,
  ],
  [
    {
      type: "ChallengeCompleted",
      challengeId: "c1",
      kind: "prompt_sprint",
      title: "Sprint",
      rewardDollars: dollars(50),
      rewardXp: xp(10),
    },
    "sfx",
    sounds.playChallengeCompleted,
  ],
  [
    { type: "ChallengeFailed", challengeId: "c1", kind: "prompt_sprint", title: "Sprint" },
    "sfx",
    sounds.playChallengeFailed,
  ],
  [{ type: "ActAdvanced", from: 1, to: 2, careerLevel: "mid" }, "sfx", sounds.playActPromoted],
  [
    { type: "BossStarted", bossId: "boss-1", target: 4, durationSec: seconds(45) },
    "sfx",
    sounds.playBossStarted,
  ],
  [
    { type: "MergeConflictTriggered", laneA: 0, laneB: 1, resolved: false },
    "sfx",
    sounds.playMergeConflict,
  ],
  [
    { type: "MergeConflictTriggered", laneA: 0, laneB: 1, resolved: true },
    "sfx",
    sounds.playMergeResolved,
  ],
  [
    { type: "SquawkBannerShown", bannerId: "b1", channelId: "dm:dana" },
    "sfx",
    sounds.playSquawkBloop,
  ],
];

describe("main-sound routing", () => {
  it("routes every dedicated event to its expected channel, patch, and monotonic seed", () => {
    const state = createInitialState(1);
    const { player, calls } = createRecordingPlayer();
    let now = 1000;
    const dispatch = createSoundDispatcher(player, { nowMs: () => now });

    for (const [event, expectedChannel, expectedPatch] of ROUTING_CASES) {
      now += 1000;
      const before = calls.length;
      dispatch(event, state);
      expect(calls.length, event.type).toBe(before + 1);
      const last = calls[calls.length - 1];
      expect(last?.channel, event.type).toBe(expectedChannel);
      expect(last?.patch, event.type).toBe(expectedPatch);
    }
    expect(calls.map((c) => c.seed)).toEqual(calls.map((_, index) => index + 1));
  });

  it("maps BossCompleted victory/defeat and conditional merge resolution cleanly", () => {
    const baseBoss = {
      type: "BossCompleted" as const,
      bossId: "b1",
      rewardDollars: dollars(100),
      rewardXp: xp(50),
      rewardLessons: lessons(2),
      collectibleId: null,
    };
    expect(soundKeyFor({ ...baseBoss, victory: true })).toBe("ChallengeCompleted");
    expect(soundKeyFor({ ...baseBoss, victory: false })).toBe("ChallengeFailed");
    expect(
      soundKeyFor({ type: "MergeConflictTriggered", laneA: 0, laneB: 1, resolved: false }),
    ).toBe("MergeConflictTriggered");
    expect(
      soundKeyFor({ type: "MergeConflictTriggered", laneA: 0, laneB: 1, resolved: true }),
    ).toBe("mergeConflictResolved");
  });

  it("throttles rapid-fire cues per key without blocking unrelated cues", () => {
    const state = createInitialState(2);
    const { player, calls } = createRecordingPlayer();
    let now = 500;
    const dispatch = createSoundDispatcher(player, { nowMs: () => now });

    const stream: DomainEvent = {
      type: "HunkStreamed",
      hunkId: "h1",
      ticketId: "t_01_button",
      lineCount: 3,
    };
    const accept: DomainEvent = {
      type: "HunkAccepted",
      hunkId: "h1",
      viaLgtm: true,
      hadBug: false,
      bountyDollars: dollars(5),
    };
    const squawk: DomainEvent = { type: "SquawkBannerShown", bannerId: "b1", channelId: "general" };

    dispatch(stream, state);
    now += 15;
    dispatch(stream, state);
    now += 20;
    dispatch(stream, state);
    expect(calls).toHaveLength(1);

    dispatch(accept, state);
    expect(calls).toHaveLength(2);

    now += 20;
    dispatch(accept, state);
    expect(calls).toHaveLength(2);
    now += (CUE_MIN_GAP_MS.HunkAccepted ?? 40) - 20;
    dispatch(accept, state);
    expect(calls).toHaveLength(3);

    now += CUE_MIN_GAP_MS.HunkStreamed ?? 45;
    dispatch(stream, state);
    expect(calls).toHaveLength(4);

    dispatch(squawk, state);
    now += 250;
    dispatch(squawk, state);
    expect(calls).toHaveLength(5);
    now += 150;
    dispatch(squawk, state);
    expect(calls).toHaveLength(6);
  });

  it("keeps incident-channel Squawk banners quiet while an incident is active", () => {
    const incidentState = stateWithActiveIncident();
    const { player, calls } = createRecordingPlayer();
    const dispatch = createSoundDispatcher(player, { nowMs: () => 1000 });

    dispatch({ type: "SquawkBannerShown", bannerId: "b1", channelId: "incidents" }, incidentState);
    expect(calls).toHaveLength(0);

    dispatch({ type: "SquawkBannerShown", bannerId: "b2", channelId: "dm:dana" }, incidentState);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.patch).toBe(sounds.playSquawkBloop);
  });

  it("ignores silent events like TipDismissed and background SquawkMessagePosted", () => {
    const state = createInitialState(3);
    const { player, calls } = createRecordingPlayer();
    const dispatch = createSoundDispatcher(player, { nowMs: () => 1000 });

    dispatch({ type: "TipDismissed", tipId: "tip-1" }, state);
    dispatch({ type: "SquawkMessagePosted", channelId: "general", messageId: "m1" }, state);
    expect(calls).toHaveLength(0);
  });
});
