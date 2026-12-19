/**
 * V6 juice sound routing: P0, P1, and P2 DomainEvents -> named V6 cues through one shared 350 ms
 * big-sting limiter (drop, or queue once), -6 dB snap ducking, crit snap suppression, combo snap
 * seeds, and V6 haptics pulses.
 */
import { DOPAMINE_TUNING } from "./core/content/dopamine-tuning";
import { getStickerDef } from "./core/content/v6/stickers";
import type { DomainEvent } from "./core/events";
import { isAutopilotActivelyRunning } from "./core/formulas-v6";
import type { GameState } from "./core/state";
import type { PromptStance } from "./core/state-v6";
import type { AudioEngine } from "./platform/audio-engine";
import { comboSnapSeed } from "./platform/audio-patches-core";
import { REEL_DURATION_SEC, V6_ALT_SEED } from "./platform/audio-patches-juice";
import { V6_SOUND_PATCHES } from "./platform/audio-sounds";
import type { V6SoundActionName } from "./platform/audio-sounds";
import type { Haptics } from "./platform/haptics";

/** Structural audio player subset needed by createSoundDispatcher / createV6CuePlayer. */
export type SoundPlayer = Pick<AudioEngine, "play">;

export const BIG_STING_GAP_MS = 350;
/** HunkAccepted snaps are ducked -6 dB (gain 0.5) for 250 ms after a big sting starts. */
export const SNAP_DUCK_MS = 250;
export const SNAP_DUCK_GAIN = 0.5;
/** The coin landing follows the reel roll by `V6_REEL_DURATION_MS` (1200 ms). */
export const JACKPOT_LAND_DELAY_MS = REEL_DURATION_SEC * 1000;
const LAND_MS = JACKPOT_LAND_DELAY_MS;

/** A named V6 cue request; `delayMs` defers it (e.g. the jackpot landing after the reel). */
export interface V6Cue {
  readonly name: V6SoundActionName;
  readonly seed: number;
  readonly delayMs?: number;
}

export interface V6CuePlayerOptions {
  readonly nowMs?: () => number;
  readonly schedule?: (run: () => void, delayMs: number) => void;
  readonly haptics?: Pick<Haptics, "pulse">;
}

export interface V6CuePlayer {
  /** Plays the cues for a V6 event; true when handled (incl. silent or a crit-replaced snap). */
  handleEvent(event: DomainEvent, state?: GameState): boolean;
  /** Plays any V6 cue by name through the shared limiter (P1 events, UI announcements). */
  playV6Action(name: V6SoundActionName, seed?: number): boolean;
  /** Gain for HunkAccepted snaps: SNAP_DUCK_GAIN during a big sting, else 1. */
  snapGainScale(): number;
}

export function readNowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

const CRIT_SEED_MAX = 40;
const STANCE_SEEDS: Readonly<Record<PromptStance, number>> = {
  careful: 0,
  standard: 1,
  ultra: 2,
  yolo: 3,
};

function comboTier(multiplier: number): number {
  return Math.max(1, Math.round((multiplier - 1) / DOPAMINE_TUNING.combo.bonusPerTier));
}

function routeP0EventCue(event: DomainEvent): readonly V6Cue[] | null {
  if (event.type === "ComboChanged") {
    return event.broken
      ? [{ name: "comboBreak", seed: event.comboCount }]
      : [{ name: "comboTierUp", seed: comboTier(event.multiplier) }];
  }
  if (event.type === "HunkCritted") {
    const base = Math.min(event.comboCount, CRIT_SEED_MAX);
    return [{ name: "critDing", seed: event.primed === true ? V6_ALT_SEED + base : base }];
  }
  if (event.type === "OneShotLanded") return [{ name: "oneShotChord", seed: event.creditGranted }];
  if (event.type === "ShipJackpot") {
    const seed = event.multiplier;
    return [
      { name: "jackpotRoll", seed },
      { name: "jackpotLand", seed, delayMs: LAND_MS },
    ];
  }
  if (event.type === "LayoffBlitzStarted") {
    return [{ name: "layoffBlitz", seed: Math.round(event.cashMultiplier) }];
  }
  return event.type === "GoldenPromptMissed" ? [] : null;
}

function routeP1CoreCue(event: DomainEvent): readonly V6Cue[] | null {
  if (event.type === "VibeCheckStarted") return [{ name: "vibeDrumroll", seed: 0 }];
  if (event.type === "VibeCheckRevealed") {
    const seed = Math.round(event.multiplier);
    if (event.outcome === "win") return [{ name: "vibeWin", seed }];
    return [{ name: event.outcome === "warn" ? "vibeWarn" : "vibeFire", seed }];
  }
  if (event.type === "TestNecromancerBounty") {
    return [{ name: "necromancerBounty", seed: event.count }];
  }
  if (event.type === "AgentWandered") {
    return event.outcome === "viral" ? [{ name: "wanderViral", seed: event.usersGained }] : [];
  }
  if (event.type === "CritPrimed") return [{ name: "critPrimed", seed: 0 }];
  if (event.type === "MergeLordActivated") {
    return [{ name: "mergeLord", seed: Math.round(event.multiplier) }];
  }
  if (event.type === "SurgeStarted") {
    return [{ name: event.kind === "product_hunt" ? "productHunt" : "surgeFanfare", seed: 0 }];
  }
  if (event.type === "SurgeAutoscaled") return [{ name: "surgeAutoscale", seed: event.level }];
  return null;
}

function routeP1P2Cue(event: DomainEvent, state?: GameState): readonly V6Cue[] | null {
  if (event.type === "PromptStanceChanged") {
    return [{ name: "stanceSwitch", seed: STANCE_SEEDS[event.stance] }];
  }
  if (event.type === "RewriteAvailable") return [{ name: "rewriteReady", seed: 0 }];
  if (event.type === "RewriteBlockSmashed") {
    return [{ name: "rewriteSmash", seed: event.smashed }];
  }
  if (event.type === "RewriteCompleted") {
    return event.success ? [{ name: "rewriteComplete", seed: event.stacks }] : null;
  }
  if (event.type === "StickerDropped") {
    const isLegendary = getStickerDef(event.stickerId)?.rarity === "legendary";
    return [{ name: "stickerDrop", seed: isLegendary ? V6_ALT_SEED : 0 }];
  }
  if (event.type === "AutopilotStarted") return [{ name: "autopilotEngage", seed: 0 }];
  if (event.type === "AutopilotEnded") {
    if (event.outcome === "cascade") return [];
    return [{ name: "autopilotEnd", seed: event.outcome === "cancelled" ? V6_ALT_SEED : 0 }];
  }
  if (event.type === "TicketShipped") {
    return state !== undefined && isAutopilotActivelyRunning(state)
      ? [{ name: "autopilotTick", seed: state.v6.autopilot.ticketsShipped }]
      : null;
  }
  if (event.type === "ActAdvanced") {
    if (event.to === 2) return [{ name: "eraMorphSwell", seed: 0 }];
    if (event.to === 3) return [];
    return null;
  }
  if (event.type === "JobHopCompleted") return [{ name: "eraMorphSwell", seed: V6_ALT_SEED }];
  return null;
}

/** Maps P0/P1/P2 V6 events to their cues: null = legacy/unhandled event, [] = deliberately silent. */
export function routeV6EventCue(event: DomainEvent, state?: GameState): readonly V6Cue[] | null {
  return routeP0EventCue(event) ?? routeP1CoreCue(event) ?? routeP1P2Cue(event, state);
}

/** Seed for a legacy cue: review line steps, Merge Lord chains, combo snap ladder, else variation. */
export function cueSeedFor(event: DomainEvent, state: GameState, variationSeed: number): number {
  if (event.type === "ReviewLineChecked") return event.reviewedLines;
  if (event.type === "MergeLordProgress") return event.chain;
  const combo = state.editor.comboCount;
  if (event.type === "HunkAccepted" && combo > 0) return comboSnapSeed(combo);
  return variationSeed;
}

interface LimiterState {
  readonly audio: SoundPlayer;
  readonly haptics: Pick<Haptics, "pulse"> | undefined;
  readonly nowMs: () => number;
  readonly schedule: (run: () => void, delayMs: number) => void;
  readonly lastPlayedAt: Map<V6SoundActionName, number>;
  gateAt: number;
  gatePriority: number;
  pending: V6Cue | null;
}

function enqueueSting(lim: LimiterState, cue: V6Cue, now: number): void {
  if (lim.pending !== null) return;
  lim.pending = cue;
  const waitMs = lim.gateAt + BIG_STING_GAP_MS - now;
  lim.schedule(() => {
    lim.pending = null;
    playCue(lim, cue);
  }, waitMs);
}

function playCue(lim: LimiterState, cue: V6Cue): boolean {
  const now = lim.nowMs();
  const sound = V6_SOUND_PATCHES[cue.name];
  const { gap, sting, queue, haptic } = sound.meta;
  const previous = lim.lastPlayedAt.get(cue.name);
  if (gap !== undefined && previous !== undefined && now - previous < gap) return false;
  if (sting !== undefined) {
    if (now - lim.gateAt < BIG_STING_GAP_MS && sting <= lim.gatePriority) {
      if (queue === true) enqueueSting(lim, cue, now);
      return false;
    }
    lim.gateAt = now;
    lim.gatePriority = sting;
  }
  lim.lastPlayedAt.set(cue.name, now);
  if (haptic !== undefined) lim.haptics?.pulse(haptic);
  return lim.audio.play(sound.channel, sound.patch, cue.seed);
}

function dispatchCue(lim: LimiterState, cue: V6Cue): boolean {
  const delayMs = cue.delayMs ?? 0;
  if (delayMs <= 0) return playCue(lim, cue);
  lim.schedule(() => playCue(lim, { name: cue.name, seed: cue.seed }), delayMs);
  return true;
}

function defaultSchedule(run: () => void, delayMs: number): void {
  globalThis.setTimeout(run, delayMs);
}

/** Creates the V6 cue player sharing one big-sting limiter across events and named actions. */
export function createV6CuePlayer(audio: SoundPlayer, opts: V6CuePlayerOptions = {}): V6CuePlayer {
  const lim: LimiterState = {
    audio,
    haptics: opts.haptics,
    nowMs: opts.nowMs ?? readNowMs,
    schedule: opts.schedule ?? defaultSchedule,
    lastPlayedAt: new Map(),
    gateAt: Number.NEGATIVE_INFINITY,
    gatePriority: 0,
    pending: null,
  };
  let critHunkId: string | null = null;
  return {
    handleEvent(event, state) {
      if (event.type === "HunkAccepted" && event.hunkId === critHunkId) {
        critHunkId = null;
        return true;
      }
      const cues = routeV6EventCue(event, state);
      const played = cues?.map((cue) => dispatchCue(lim, cue)) ?? [];
      // A played crit ding carries the snap transient, so its HunkAccepted snap is skipped.
      if (event.type === "HunkCritted") critHunkId = played[0] === true ? event.hunkId : null;
      return cues !== null;
    },
    playV6Action: (name, seed = 0) => playCue(lim, { name, seed }),
    snapGainScale: () => (lim.nowMs() - lim.gateAt < SNAP_DUCK_MS ? SNAP_DUCK_GAIN : 1),
  };
}
