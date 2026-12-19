import { dollars, ratio, seconds } from "./units";
import type { Dollars, Ratio, Seconds, Users } from "./units";

/** Prompt Strategy Card stance applied to every manual and agent prompt. */
export type PromptStance = "standard" | "careful" | "ultra" | "yolo";

/** Possible outcomes of a Vibe Check gamble. */
export type VibeOutcome = "win" | "warn" | "fire";

/** Live Vibe Check outcome probabilities (ratios summing to 1.0). */
export interface VibeOdds {
  readonly win: Ratio;
  readonly warn: Ratio;
  readonly fire: Ratio;
}

/** An in-flight 1.2s Vibe Check reveal roll. */
export interface VibeRoll {
  readonly prId: string;
  readonly outcome: VibeOutcome;
  readonly odds: VibeOdds;
  readonly multiplier: number;
  readonly revealAtSec: Seconds;
}

/** Vibe Check subsystem state. */
export interface VibeState {
  readonly pending: VibeRoll | null;
  readonly rolledPrIds: readonly string[];
  readonly winStreak: number;
  readonly lastOutcome: VibeOutcome | null;
  readonly lastCaption: string | null;
  readonly lastPrId: string | null;
}

/** Exploitable Model Quirks runtime state (Test Necromancer, Wander, Thinking Bubble, Merge Lord). */
export interface QuirkState {
  readonly critPrimed: boolean;
  readonly bubbleTappedForStall: boolean;
  readonly mergeLordChain: number;
  readonly mergeLordRemainingSec: Seconds;
  readonly necromancerCount: number;
  readonly bubblesTapped: number;
  readonly lastWanderAtSec: Seconds | null;
}

/** Positive-chaos Viral Surge kinds. */
export type SurgeKind = "front_page" | "product_hunt" | "influencer_bug";

/** Player choice for the Influencer Bug surge. */
export type SurgeChoice = "lean_in" | "patch";

/** Active Viral Surge window (Front Page 45s or Influencer Bug 20s). */
export interface ActiveSurge {
  readonly id: string;
  readonly kind: "front_page" | "influencer_bug";
  readonly remainingSec: Seconds;
  readonly durationSec: Seconds;
  readonly autoscaleLevel: 0 | 1 | 2 | 3;
  readonly lastAutoscaleAtSec: Seconds | null;
  readonly choice: SurgeChoice | null;
  readonly roastSeq: number;
  readonly roastClockSec: Seconds;
  readonly usersGained: Users;
  readonly dollarsGained: Dollars;
}

/** Viral Surge subsystem state. */
export interface SurgeState {
  readonly active: ActiveSurge | null;
  readonly nextEligibleAtSec: Seconds;
  readonly count: number;
}

/** Tech Debt meter and permanent Rewrite stack state. */
export interface DebtState {
  readonly level01: Ratio;
  readonly rewriteStacks: number;
  readonly rewriteAnnounced: boolean;
}

/** One legacy file block inside "The Rewrite" 30s minigame. */
export interface RewriteBlock {
  readonly index: number;
  readonly label: string;
  readonly rustLabel: string;
  readonly hitsLeft: number;
  readonly maxHits: number;
}

/** Active 30s "The Rewrite" minigame state. */
export interface RewriteState {
  readonly remainingSec: Seconds;
  readonly durationSec: Seconds;
  readonly blocks: readonly RewriteBlock[];
  readonly smashed: number;
  readonly target: number;
}

/** Canonical identifier for one of the 16 V6 collectible laptop stickers. */
export type StickerId = string;

/** Collectible laptop stickers inventory state. */
export interface StickerState {
  readonly owned: readonly StickerId[];
  readonly unseen: readonly StickerId[];
}

/** Lifecycle phase of the Late-Act-2 60s Autopilot beat. */
export type AutopilotPhase = "locked" | "offered" | "running" | "done";

/** Terminal outcome of a 60s Autopilot run. */
export type AutopilotOutcome = "brilliant" | "cascade" | "cancelled";

/** 60s Autopilot beat state. */
export interface AutopilotState {
  readonly phase: AutopilotPhase;
  readonly remainingSec: Seconds;
  readonly durationSec: Seconds;
  readonly ticketsShipped: number;
  readonly dollarsEarned: Dollars;
  readonly bugsShipped: number;
  readonly lastOutcome: AutopilotOutcome | null;
}

/** Act 3 Swarm lane auto-judging risk policy. */
export type RiskPolicy = "careful" | "balanced" | "yolo";

/** Cumulative V6 statistics for sticker unlocks, telemetry, and career UI. */
export interface V6Stats {
  readonly crits: number;
  readonly oneShots: number;
  readonly jackpots: number;
  readonly bestJackpot: number;
  readonly vibeWins: number;
  readonly vibeWarns: number;
  readonly vibeFires: number;
  readonly surges: number;
  readonly rewrites: number;
  readonly goldenMissed: number;
}

/** Root V6 P1 + P2 state slice persisted optionally under `state.v6` (SAVE_VERSION stays 2). */
export interface V6State {
  readonly stance: PromptStance;
  readonly vibe: VibeState;
  readonly quirks: QuirkState;
  readonly surge: SurgeState;
  readonly debt: DebtState;
  readonly rewrite: RewriteState | null;
  readonly stickers: StickerState;
  readonly autopilot: AutopilotState;
  readonly riskPolicy: RiskPolicy;
  readonly stats: V6Stats;
}

function createInitialV6Stats(): V6Stats {
  return {
    crits: 0,
    oneShots: 0,
    jackpots: 0,
    bestJackpot: 0,
    vibeWins: 0,
    vibeWarns: 0,
    vibeFires: 0,
    surges: 0,
    rewrites: 0,
    goldenMissed: 0,
  };
}

function createInitialAutopilotState(): AutopilotState {
  return {
    phase: "locked",
    remainingSec: seconds(0),
    durationSec: seconds(60),
    ticketsShipped: 0,
    dollarsEarned: dollars(0),
    bugsShipped: 0,
    lastOutcome: null,
  };
}

/** Creates default V6State for a fresh run or backward-compatible v1/v2 save hydration. */
export function createInitialV6State(): V6State {
  return {
    stance: "standard",
    vibe: {
      pending: null,
      rolledPrIds: [],
      winStreak: 0,
      lastOutcome: null,
      lastCaption: null,
      lastPrId: null,
    },
    quirks: {
      critPrimed: false,
      bubbleTappedForStall: false,
      mergeLordChain: 0,
      mergeLordRemainingSec: seconds(0),
      necromancerCount: 0,
      bubblesTapped: 0,
      lastWanderAtSec: null,
    },
    surge: { active: null, nextEligibleAtSec: seconds(0), count: 0 },
    debt: { level01: ratio(0), rewriteStacks: 0, rewriteAnnounced: false },
    rewrite: null,
    stickers: { owned: [], unseen: [] },
    autopilot: createInitialAutopilotState(),
    riskPolicy: "balanced",
    stats: createInitialV6Stats(),
  };
}

/**
 * Carries over permanent V6 progression across a Job Hop (stickers, stats, rewriteStacks, riskPolicy)
 * while resetting act-local transient mechanics (vibe, surges, debt meter, rewrite, stance, quirks).
 */
export function resetV6ForJobHop(prev: V6State): V6State {
  const fresh = createInitialV6State();
  return {
    ...fresh,
    quirks: {
      ...fresh.quirks,
      necromancerCount: prev.quirks.necromancerCount,
      bubblesTapped: prev.quirks.bubblesTapped,
    },
    debt: {
      level01: ratio(0),
      rewriteStacks: prev.debt.rewriteStacks,
      rewriteAnnounced: false,
    },
    stickers: prev.stickers,
    autopilot: prev.autopilot.phase === "done" ? prev.autopilot : fresh.autopilot,
    riskPolicy: prev.riskPolicy,
    stats: prev.stats,
  };
}
