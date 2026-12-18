/**
 * Composition-root sound routing: DomainEvents -> procedural WebAudio patches (platform/audio-sounds),
 * with per-cue rapid-fire anti-fatigue throttling for Act 3 Swarm and hold-to-buy bursts.
 */
import type { DomainEvent } from "./core/events";
import type { GameState } from "./core/state";
import type { AudioEngine } from "./platform/audio-engine";
import { SOUND_PATCHES } from "./platform/audio-sounds";
import type { SoundKey } from "./platform/audio-sounds";
import type { SoundDispatcher } from "./shell/game-loop";

/** Events that reuse another cue's procedural patch: event type -> target SoundKey. */
const SOUND_ALIASES: Readonly<Partial<Record<DomainEvent["type"], SoundKey>>> = {
  AchievementUnlocked: "GoldenPromptActivated",
  BossLineMiss: "ReviewLineMiss",
  BossSecretScrubbed: "BugCaught",
  EndingReached: "FlowStateActivated",
  JobHopCompleted: "ActAdvanced",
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

/** Optional clock injection for deterministic sound-throttling tests. */
export interface SoundDispatcherOptions {
  readonly nowMs?: () => number;
}

/** Structural audio player subset needed by createSoundDispatcher. */
export type SoundPlayer = Pick<AudioEngine, "play">;

function readNowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function shouldMuteQuietBanner(event: DomainEvent, state: GameState): boolean {
  if (event.type !== "SquawkBannerShown") return false;
  return event.channelId === "incidents" && state.events.activeEvent?.kind === "incident";
}

/** Maps a DomainEvent to its resolved SoundKey (handling conditional victory / resolution cues). */
export function soundKeyFor(event: DomainEvent): SoundKey {
  if (event.type === "BossCompleted") {
    return event.victory ? "ChallengeCompleted" : "ChallengeFailed";
  }
  if (event.type === "MergeConflictTriggered" && event.resolved) {
    return "mergeConflictResolved";
  }
  return SOUND_ALIASES[event.type] ?? event.type;
}

/** Routes DomainEvents to procedural WebAudio sound patches with monotonic seeds and throttling. */
export function createSoundDispatcher(
  audio: SoundPlayer,
  options: SoundDispatcherOptions = {},
): SoundDispatcher {
  const nowMs = options.nowMs ?? readNowMs;
  const lastPlayedAt = new Map<SoundKey, number>();
  let variationSeed = 0;

  return (event, state) => {
    if (shouldMuteQuietBanner(event, state)) return;
    const key = soundKeyFor(event);
    const cue = SOUND_PATCHES[key];
    if (!cue) return;

    const minGap = CUE_MIN_GAP_MS[key];
    const timestamp = nowMs();
    const previous = lastPlayedAt.get(key);
    if (minGap !== undefined && previous !== undefined && timestamp - previous < minGap) {
      return;
    }

    lastPlayedAt.set(key, timestamp);
    variationSeed += 1;
    const seed = event.type === "ReviewLineChecked" ? event.reviewedLines : variationSeed;
    audio.play(cue.channel, cue.patch, seed);
  };
}
