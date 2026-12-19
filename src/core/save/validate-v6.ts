import { V6_TUNING } from "../content/v6/tuning-v6";
import type {
  PromptStance,
  QuirkState,
  RiskPolicy,
  V6State,
  V6Stats,
  VibeOdds,
  VibeOutcome,
  VibeRoll,
  VibeState,
} from "../state-v6";
import { ratio, seconds } from "../units";
import { isFiniteNumber, isPlainObject } from "./guard-utils";
import {
  hydrateAutopilotState,
  hydrateDebtState,
  hydrateRewriteState,
  hydrateStickerState,
  hydrateSurgeState,
  lenientBool,
  lenientInt,
  lenientLiteral,
  lenientNumber,
} from "./validate-v6-parts";

const PROMPT_STANCES: readonly PromptStance[] = ["standard", "careful", "ultra", "yolo"];
const VIBE_OUTCOMES: readonly VibeOutcome[] = ["win", "warn", "fire"];
const RISK_POLICIES: readonly RiskPolicy[] = ["careful", "balanced", "yolo"];

function hydrateVibeOdds(raw: unknown): VibeOdds {
  if (!isPlainObject(raw)) {
    return {
      win: V6_TUNING.vibeCheck.baseWinOdds,
      warn: V6_TUNING.vibeCheck.baseWarnOdds,
      fire: V6_TUNING.vibeCheck.baseFireOdds,
    };
  }
  const win = lenientNumber(raw, "win", V6_TUNING.vibeCheck.baseWinOdds, 0, 1);
  const warn = lenientNumber(raw, "warn", V6_TUNING.vibeCheck.baseWarnOdds, 0, 1);
  const fire = lenientNumber(raw, "fire", V6_TUNING.vibeCheck.baseFireOdds, 0, 1);
  const sum = win + warn + fire;
  if (sum <= 0) {
    return {
      win: V6_TUNING.vibeCheck.baseWinOdds,
      warn: V6_TUNING.vibeCheck.baseWarnOdds,
      fire: V6_TUNING.vibeCheck.baseFireOdds,
    };
  }
  if (Math.abs(sum - 1) < 1e-6) {
    return { win: ratio(win), warn: ratio(warn), fire: ratio(fire) };
  }
  return { win: ratio(win / sum), warn: ratio(warn / sum), fire: ratio(fire / sum) };
}

function hydrateVibeRoll(raw: unknown): VibeRoll | null {
  if (!isPlainObject(raw)) return null;
  const prId = typeof raw["prId"] === "string" && raw["prId"].length > 0 ? raw["prId"] : null;
  if (prId === null) return null;
  const outcome = lenientLiteral(raw["outcome"], VIBE_OUTCOMES, "win");
  const multiplier = lenientNumber(raw, "multiplier", 1, 1, 10);
  const revealAtSec = seconds(lenientNumber(raw, "revealAtSec", 0, 0));
  return {
    prId,
    outcome,
    odds: hydrateVibeOdds(raw["odds"]),
    multiplier,
    revealAtSec,
  };
}

function hydrateVibeState(raw: unknown, defaults: VibeState): VibeState {
  if (!isPlainObject(raw)) return defaults;
  const rolled: string[] = [];
  if (Array.isArray(raw["rolledPrIds"])) {
    for (const item of raw["rolledPrIds"]) {
      if (typeof item === "string" && item.length > 0) rolled.push(item);
    }
  }
  const capped = rolled.slice(-V6_TUNING.vibeCheck.maxRolledHistory);
  const rawLastOutcome = raw["lastOutcome"];
  const lastOutcome =
    rawLastOutcome === "win" || rawLastOutcome === "warn" || rawLastOutcome === "fire"
      ? lenientLiteral(rawLastOutcome, VIBE_OUTCOMES, "win")
      : null;
  const lastCaption = typeof raw["lastCaption"] === "string" ? raw["lastCaption"] : null;
  const lastPrId = typeof raw["lastPrId"] === "string" ? raw["lastPrId"] : null;
  return {
    pending: hydrateVibeRoll(raw["pending"]),
    rolledPrIds: capped,
    winStreak: lenientInt(raw, "winStreak", defaults.winStreak, 0),
    lastOutcome,
    lastCaption,
    lastPrId,
  };
}

function hydrateQuirkState(raw: unknown, defaults: QuirkState): QuirkState {
  if (!isPlainObject(raw)) return defaults;
  const lastWanderRaw = raw["lastWanderAtSec"];
  const lastWanderAtSec =
    isFiniteNumber(lastWanderRaw) && lastWanderRaw >= 0 ? seconds(lastWanderRaw) : null;
  return {
    critPrimed: lenientBool(raw, "critPrimed", defaults.critPrimed),
    bubbleTappedForStall: lenientBool(raw, "bubbleTappedForStall", defaults.bubbleTappedForStall),
    mergeLordChain: lenientInt(
      raw,
      "mergeLordChain",
      defaults.mergeLordChain,
      0,
      V6_TUNING.quirks.mergeLordTargetChain,
    ),
    mergeLordRemainingSec: seconds(
      lenientNumber(raw, "mergeLordRemainingSec", defaults.mergeLordRemainingSec, 0, 300),
    ),
    necromancerCount: lenientInt(raw, "necromancerCount", defaults.necromancerCount, 0),
    bubblesTapped: lenientInt(raw, "bubblesTapped", defaults.bubblesTapped, 0),
    lastWanderAtSec,
  };
}

function hydrateV6Stats(raw: unknown, defaults: V6Stats): V6Stats {
  if (!isPlainObject(raw)) return defaults;
  return {
    crits: lenientInt(raw, "crits", defaults.crits, 0),
    oneShots: lenientInt(raw, "oneShots", defaults.oneShots, 0),
    jackpots: lenientInt(raw, "jackpots", defaults.jackpots, 0),
    bestJackpot: lenientInt(raw, "bestJackpot", defaults.bestJackpot, 0),
    vibeWins: lenientInt(raw, "vibeWins", defaults.vibeWins, 0),
    vibeWarns: lenientInt(raw, "vibeWarns", defaults.vibeWarns, 0),
    vibeFires: lenientInt(raw, "vibeFires", defaults.vibeFires, 0),
    surges: lenientInt(raw, "surges", defaults.surges, 0),
    rewrites: lenientInt(raw, "rewrites", defaults.rewrites, 0),
    goldenMissed: lenientInt(raw, "goldenMissed", defaults.goldenMissed, 0),
  };
}

/**
 * Leniently validates and hydrates the optional `state.v6` root slice.
 * Never returns a corrupt save error: missing or garbled V6 sub-fields cleanly fall back to
 * `defaults` so SAVE_VERSION stays 2 and all legacy v1/v2 saves load seamlessly.
 */
export function validateV6Section(raw: unknown, defaults: V6State): V6State {
  if (!isPlainObject(raw)) return defaults;
  return {
    stance: lenientLiteral(raw["stance"], PROMPT_STANCES, defaults.stance),
    vibe: hydrateVibeState(raw["vibe"], defaults.vibe),
    quirks: hydrateQuirkState(raw["quirks"], defaults.quirks),
    surge: hydrateSurgeState(raw["surge"], defaults.surge),
    debt: hydrateDebtState(raw["debt"], defaults.debt),
    rewrite: hydrateRewriteState(raw["rewrite"]),
    stickers: hydrateStickerState(raw["stickers"], defaults.stickers),
    autopilot: hydrateAutopilotState(raw["autopilot"], defaults.autopilot),
    riskPolicy: lenientLiteral(raw["riskPolicy"], RISK_POLICIES, defaults.riskPolicy),
    stats: hydrateV6Stats(raw["stats"], defaults.stats),
  };
}
