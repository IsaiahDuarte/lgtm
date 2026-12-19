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
import * as juice from "./audio-patches-juice";
import * as v6 from "./audio-patches-v6";
import type { SynthPatch } from "./audio-synth";
import type { V6HapticPattern } from "./haptics";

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

/** V6 cue metadata consumed by main-sound-v6's limiter (★ = `sting`, sharing one 350 ms gate). */
export interface V6CueMeta {
  /** Per-cue anti-fatigue minimum gap in ms. */
  readonly gap?: number;
  /** Big-sting priority; a strictly higher priority may override the current gate holder. */
  readonly sting?: number;
  /** A blocked big sting queues once (max 1 pending) instead of being dropped. */
  readonly queue?: boolean;
  readonly haptic?: V6HapticPattern;
}
export interface V6SoundCue extends SoundCue {
  readonly patch: SynthPatch;
  readonly meta: V6CueMeta;
}
const sfx = (patch: SynthPatch, meta: V6CueMeta = {}): V6SoundCue => ({
  channel: "sfx",
  patch,
  meta,
});

/** V6 juice (P0) and P1/P2 cues, played by name through main-sound-v6's big-sting limiter. */
const V6_SOUND_CUES = {
  comboTierUp: sfx(juice.playComboTierUp, { gap: 600, sting: 1 }),
  comboBreak: sfx(juice.playComboBreak, { gap: 800, haptic: "comboBreak" }),
  critDing: sfx(juice.playCritDing, { gap: 180, sting: 3, haptic: "crit" }),
  oneShotChord: sfx(juice.playOneShotChord, { gap: 2000, sting: 5, haptic: "oneShot" }),
  jackpotRoll: sfx(juice.playJackpotRoll, { gap: 2000 }),
  jackpotLand: sfx(juice.playJackpotLand, { sting: 5, queue: true, haptic: "jackpot" }),
  layoffBlitz: sfx(juice.playLayoffBlitz, { gap: 2000, sting: 4 }),
  vibeDrumroll: sfx(v6.playVibeDrumroll, { gap: 1500 }),
  vibeWin: sfx(v6.playVibeWin, { sting: 1 }),
  vibeWarn: sfx(v6.playVibeWarn),
  vibeFire: sfx(v6.playVibeFire),
  necromancerBounty: sfx(v6.playNecromancerBounty, { gap: 1000 }),
  wanderViral: sfx(v6.playWanderViral, { gap: 4000 }),
  critPrimed: sfx(v6.playCritPrimed, { gap: 1000 }),
  mergeLord: sfx(v6.playMergeLord, { sting: 3 }),
  surgeFanfare: sfx(v6.playSurgeFanfare, { gap: 30_000, sting: 4 }),
  surgeAutoscale: sfx(v6.playSurgeAutoscale, { gap: 300 }),
  productHunt: sfx(v6.playProductHunt, { sting: 4 }),
  stanceSwitch: sfx(v6.playStanceSwitch, { gap: 80 }),
  rewriteReady: sfx(v6.playRewriteReady),
  rewriteSmash: sfx(v6.playRewriteSmash, { gap: 50, haptic: "rewriteSmash" }),
  rewriteComplete: sfx(v6.playRewriteComplete, { sting: 3, queue: true }),
  stickerDrop: sfx(v6.playStickerDrop, { sting: 2, queue: true }),
  eraMorphSwell: sfx(v6.playEraMorphSwell),
  autopilotEngage: sfx(v6.playAutopilotEngage, { sting: 3 }),
  autopilotTick: sfx(v6.playAutopilotTick, { gap: 200 }),
  autopilotEnd: sfx(v6.playAutopilotEnd),
  benchmarkReveal: sfx(v6.playBenchmarkReveal),
  offlineSummary: sfx(v6.playOfflineSummary),
  finaleConverge: sfx(v6.playFinaleConverge),
} as const;

/** Every V6 cue name; each is guaranteed a patch by V6_SOUND_PATCHES' full Record type. */
export type V6SoundActionName = keyof typeof V6_SOUND_CUES;
export type SoundActionName = "keyClack" | "uiTap" | "mergeConflictResolved" | V6SoundActionName;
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

/** V6 cue registry (kept apart from SOUND_PATCHES so legacy event routing stays unchanged). */
export const V6_SOUND_PATCHES: Readonly<Record<V6SoundActionName, V6SoundCue>> = V6_SOUND_CUES;

/** Narrows a string-keyed cue name (e.g. a Wave 2A event mapping) to a registered V6 cue. */
export function isV6SoundActionName(name: string): name is V6SoundActionName {
  return Object.hasOwn(V6_SOUND_CUES, name);
}
