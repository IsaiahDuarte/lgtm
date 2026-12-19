/**
 * Composition-root sound routing: DomainEvents -> procedural WebAudio patches (platform/audio-sounds),
 * with per-cue anti-fatigue throttling and V7 tier-seeded thock + haptic ticks on HunkStreamed (§5.5).
 */
import { TIER_RANK, tierOf } from "./core/content/model-tiers";
import type { DomainEvent } from "./core/events";
import type { GameState } from "./core/state";
import { createV6CuePlayer, cueSeedFor, readNowMs } from "./main-sound-v6";
import type { SoundPlayer, V6CuePlayer } from "./main-sound-v6";
import { tierThockSeed } from "./platform/audio-patches-core";
import { SOUND_PATCHES } from "./platform/audio-sounds";
import type { SoundKey } from "./platform/audio-sounds";
import type { Haptics } from "./platform/haptics";
import type { SoundDispatcher } from "./shell/game-loop";

/** Events that reuse another cue's procedural patch: event type -> target SoundKey. */
const SOUND_ALIASES: Readonly<Partial<Record<DomainEvent["type"], SoundKey>>> = {
  AchievementUnlocked: "GoldenPromptActivated",
  BossLineMiss: "ReviewLineMiss",
  BossSecretScrubbed: "BugCaught",
  EndingReached: "FlowStateActivated",
  LayoffsTriggered: "BossStarted",
  MilestoneAchieved: "ChallengeCompleted",
};

/** Minimum milliseconds between consecutive triggers of the same cue (anti-fatigue gating). */
export const CUE_MIN_GAP_MS: Readonly<Partial<Record<SoundKey, number>>> = {
  HunkStreamed: 45,
  keyClack: 45,
  HunkAccepted: 40,
  UpgradePurchased: 55,
  CommitLanded: 90,
  BugCaught: 80,
  ReviewCompletedClean: 80,
  ReviewLineChecked: 35,
  ReviewLineMiss: 90,
  TicketShipped: 120,
  PrBounced: 120,
  SquawkBannerShown: 400,
  SquawkMessagePosted: 400,
};

/** Per-lane minimum gap (ms) for HunkStreamed tier thocks (§5.5). */
export const TIER_LANE_MIN_GAP_MS = 1000;
/** Haptic tick lengths (ms) by V7 tier rank 0..4 (§5.5). */
export const TIER_HAPTIC_MS = [8, 10, 14, 18, 18] as const;

export type { SoundPlayer } from "./main-sound-v6";

/** Optional clock, haptics, vibrate hook, and shared V6 cue player. */
export interface SoundDispatcherOptions {
  readonly nowMs?: () => number;
  readonly v6?: V6CuePlayer;
  readonly haptics?: Pick<Haptics, "pulse"> & Partial<Pick<Haptics, "isEnabled">>;
  readonly vibrate?: (ms: number) => void;
}

function shouldMuteQuietBanner(event: DomainEvent, state: GameState): boolean {
  if (event.type !== "SquawkBannerShown") return false;
  return event.channelId === "incidents" && state.events.activeEvent?.kind === "incident";
}

function pulseTierHaptic(rank: number, options: SoundDispatcherOptions): void {
  const ms = TIER_HAPTIC_MS[rank] ?? TIER_HAPTIC_MS[0];
  if (options.vibrate !== undefined) {
    if (options.haptics?.isEnabled?.() === false) return;
    options.vibrate(ms);
    return;
  }
  if (options.haptics === undefined || options.haptics.isEnabled?.() === false) return;
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore blocked or unsupported vibration calls on restricted browsers.
  }
}

/** Maps a DomainEvent to its resolved SoundKey (handling conditional victory / resolution cues). */
export function soundKeyFor(event: DomainEvent): SoundKey {
  if (event.type === "BossCompleted") {
    return event.victory ? "ChallengeCompleted" : "ChallengeFailed";
  }
  if (event.type === "MergeConflictTriggered" && event.resolved) {
    return "mergeConflictResolved";
  }
  if (event.type === "MergeLordProgress") {
    return "mergeConflictResolved";
  }
  if (event.type === "RewriteCompleted" && !event.success) {
    return "ChallengeFailed";
  }
  return SOUND_ALIASES[event.type] ?? event.type;
}

function allowStreamLane(
  event: DomainEvent,
  state: GameState,
  lastLanePlayedAt: Map<number, number>,
  timestamp: number,
): boolean {
  if (event.type !== "HunkStreamed") return true;
  const lane = state.editor.hunks.find((h) => h.id === event.hunkId)?.laneIndex;
  if (lane === undefined) return true;
  const prevLane = lastLanePlayedAt.get(lane);
  if (prevLane !== undefined && timestamp - prevLane < TIER_LANE_MIN_GAP_MS) return false;
  lastLanePlayedAt.set(lane, timestamp);
  return true;
}

/** Routes DomainEvents to procedural WebAudio sound patches with monotonic seeds and throttling. */
export function createSoundDispatcher(
  audio: SoundPlayer,
  options: SoundDispatcherOptions = {},
): SoundDispatcher {
  const nowMs = options.nowMs ?? readNowMs;
  const v6 =
    options.v6 ??
    createV6CuePlayer(audio, {
      nowMs,
      ...(options.haptics !== undefined ? { haptics: options.haptics } : {}),
    });
  const lastPlayedAt = new Map<SoundKey, number>();
  const lastLanePlayedAt = new Map<number, number>();
  let variationSeed = 0;

  return (event, state) => {
    if (shouldMuteQuietBanner(event, state) || v6.handleEvent(event, state)) return;
    const key = soundKeyFor(event);
    const isStream = event.type === "HunkStreamed";
    const cue = isStream ? SOUND_PATCHES.keyClack : SOUND_PATCHES[key];
    if (!cue) return;
    const minGap = CUE_MIN_GAP_MS[key];
    const timestamp = nowMs();
    const previous = lastPlayedAt.get(key);
    if (minGap !== undefined && previous !== undefined && timestamp - previous < minGap) return;
    if (!allowStreamLane(event, state, lastLanePlayedAt, timestamp)) return;

    lastPlayedAt.set(key, timestamp);
    variationSeed += 1;
    const gainScale = key === "HunkAccepted" || isStream ? v6.snapGainScale() : 1;
    if (isStream) {
      const rank = TIER_RANK[tierOf(state.model.activeModelId)];
      pulseTierHaptic(rank, options);
      audio.play(cue.channel, cue.patch, tierThockSeed(rank, variationSeed), gainScale);
      return;
    }
    audio.play(cue.channel, cue.patch, cueSeedFor(event, state, variationSeed), gainScale);
  };
}
