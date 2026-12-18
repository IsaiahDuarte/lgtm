/**
 * Sound cue registry mapping DomainEvents and UI actions to procedural WebAudio patches.
 * Synthesized recipes live in audio-patches-core.ts and audio-patches-events.ts (no audio files).
 */
import type { DomainEvent } from "../core/events";
import {
  playCommitStamp,
  playDeployWhoosh,
  playEagleEyeChime,
  playFlowSwell,
  playGoldenChime,
  playHunkStreamClack,
  playIncidentPage,
  playKeyClack,
  playLgtmSnap,
  playPrBounce,
  playUiTap,
  playUpgradeBuy,
} from "./audio-patches-core";
import {
  playActPromoted,
  playBossStarted,
  playChallengeCompleted,
  playChallengeFailed,
  playChallengeStarted,
  playGoldenSpawned,
  playIncidentResolved,
  playMergeConflict,
  playMergeResolved,
  playReviewClean,
  playReviewLineChecked,
  playReviewMiss,
  playSquawkBloop,
} from "./audio-patches-events";

export { variationUnit } from "./audio-synth";
export type { SynthAudioContext, SynthAudioNode, SynthPatch } from "./audio-synth";
export {
  playCommitStamp,
  playDeployWhoosh,
  playEagleEyeChime,
  playFlowSwell,
  playGoldenChime,
  playHunkStreamClack,
  playIncidentPage,
  playKeyClack,
  playLgtmSnap,
  playPrBounce,
  playUiTap,
  playUpgradeBuy,
} from "./audio-patches-core";
export {
  playActPromoted,
  playBossStarted,
  playChallengeCompleted,
  playChallengeFailed,
  playChallengeStarted,
  playGoldenSpawned,
  playIncidentResolved,
  playMergeConflict,
  playMergeResolved,
  playReviewClean,
  playReviewLineChecked,
  playReviewMiss,
  playSquawkBloop,
} from "./audio-patches-events";

export type SoundPatch = (
  ctx: AudioContext,
  destination: GainNode,
  now: number,
  variationSeed: number,
) => void;
export type SoundChannel = "keyboard" | "sfx";
export interface SoundCue {
  readonly channel: SoundChannel;
  readonly patch: SoundPatch;
}
export type SoundActionName = "keyClack" | "uiTap" | "mergeConflictResolved";
export type SoundKey = DomainEvent["type"] | SoundActionName;

const SOUND_CUES = {
  HunkStreamed: { channel: "keyboard", patch: playHunkStreamClack },
  keyClack: { channel: "keyboard", patch: playKeyClack },
  uiTap: { channel: "sfx", patch: playUiTap },
  HunkAccepted: { channel: "sfx", patch: playLgtmSnap },
  CommitLanded: { channel: "sfx", patch: playCommitStamp },
  BugCaught: { channel: "sfx", patch: playEagleEyeChime },
  ReviewCompletedClean: { channel: "sfx", patch: playReviewClean },
  ReviewLineChecked: { channel: "sfx", patch: playReviewLineChecked },
  ReviewLineMiss: { channel: "sfx", patch: playReviewMiss },
  TicketShipped: { channel: "sfx", patch: playDeployWhoosh },
  PrBounced: { channel: "sfx", patch: playPrBounce },
  IncidentTriggered: { channel: "sfx", patch: playIncidentPage },
  IncidentResolved: { channel: "sfx", patch: playIncidentResolved },
  FlowStateActivated: { channel: "sfx", patch: playFlowSwell },
  GoldenPromptSpawned: { channel: "sfx", patch: playGoldenSpawned },
  GoldenPromptActivated: { channel: "sfx", patch: playGoldenChime },
  UpgradePurchased: { channel: "sfx", patch: playUpgradeBuy },
  ChallengeStarted: { channel: "sfx", patch: playChallengeStarted },
  ChallengeCompleted: { channel: "sfx", patch: playChallengeCompleted },
  ChallengeFailed: { channel: "sfx", patch: playChallengeFailed },
  ActAdvanced: { channel: "sfx", patch: playActPromoted },
  BossStarted: { channel: "sfx", patch: playBossStarted },
  MergeConflictTriggered: { channel: "sfx", patch: playMergeConflict },
  mergeConflictResolved: { channel: "sfx", patch: playMergeResolved },
  SquawkBannerShown: { channel: "sfx", patch: playSquawkBloop },
} as const satisfies Readonly<Partial<Record<SoundKey, SoundCue>>>;

/** Sound cue per DomainEvent type / UI action; events without an entry are silent. */
export const SOUND_PATCHES: Readonly<Partial<Record<SoundKey, SoundCue>>> = SOUND_CUES;
