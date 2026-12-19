import { V6_TUNING } from "../content/v6/tuning-v6";
import { VIBE_OUTCOME_CAPTIONS } from "../content/v6/v6-copy";
import type { PullRequest } from "../domain-types";
import { breakShipCombo } from "../editor/dopamine";
import type { DomainEvent } from "../events";
import { spawnIncident } from "../events/incidents";
import { effectiveDollarsPerSec } from "../formulas";
import { vibeCheckOdds } from "../formulas-v6";
import { shipPullRequest } from "../pipeline/ship";
import { countStoryTicketsShippedInAct } from "../progression/acts";
import { drawFrom } from "../rng";
import type { GameState } from "../state";
import type { VibeOutcome, VibeRoll } from "../state-v6";
import { mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addDollars, addSeconds, dollars } from "../units";
import type { Dollars } from "../units";
import { applyTechDebtDelta } from "./tech-debt";

/** Returns true when Vibe Check is unlocked (Act 2 after >= 2 Act 2 story ships, or Act 3). */
export function isVibeCheckUnlocked(state: GameState): boolean {
  if (state.clock.act > V6_TUNING.vibeCheck.unlockAct) return true;
  if (state.clock.act < V6_TUNING.vibeCheck.unlockAct) return false;
  return countStoryTicketsShippedInAct(state, 2) >= V6_TUNING.vibeCheck.unlockMinAct2Ships;
}

function isVibeBlockedByTakeover(state: GameState): boolean {
  return (
    state.v6.autopilot.phase === "running" ||
    state.v6.rewrite !== null ||
    state.boss !== null ||
    state.mergeConflict !== null ||
    state.events.activeEvent?.kind === "incident"
  );
}

/** Returns true if a specific PR is eligible to start a Vibe Check gamble right now. */
export function canVibeCheckPr(state: GameState, pr: PullRequest): boolean {
  if (!isVibeCheckUnlocked(state)) return false;
  if (state.v6.vibe.pending !== null || isVibeBlockedByTakeover(state)) return false;
  if (pr.stage !== "ci" && pr.stage !== "review") return false;
  if (pr.status !== "active" && pr.status !== "waiting_manual") return false;
  return !state.v6.vibe.rolledPrIds.includes(pr.id);
}

function multiplierForOutcome(outcome: VibeOutcome): number {
  const cfg = V6_TUNING.vibeCheck;
  if (outcome === "win") return cfg.winCashMult;
  if (outcome === "warn") return cfg.warnCashMult;
  return cfg.fireCashMult;
}

function pickVibeOutcome(rollFloat: number, win: number, warn: number): VibeOutcome {
  if (rollFloat < win) return "win";
  if (rollFloat < win + warn) return "warn";
  return "fire";
}

/** Starts a 1.2s opt-in Vibe Check gamble on an in-flight PR in CI or Review. */
export function startVibeCheck(state: GameState, prId: string): StepResult {
  if (!isVibeCheckUnlocked(state)) return reject(state, "StartVibeCheck", "v6_locked");
  if (state.v6.vibe.pending !== null || isVibeBlockedByTakeover(state)) {
    return reject(state, "StartVibeCheck", "v6_busy");
  }
  const pr = state.pipeline.pullRequests.find((item) => item.id === prId);
  if (pr === undefined || !canVibeCheckPr(state, pr)) {
    return reject(state, "StartVibeCheck", "v6_invalid_target");
  }

  const odds = vibeCheckOdds(state);
  const roll = drawFrom(state.rng, "v6", (rng) => rng.nextFloat());
  const outcome = pickVibeOutcome(roll.value, odds.win, odds.warn);
  const revealInSec = V6_TUNING.vibeCheck.revealDurationSec;
  const pending: VibeRoll = {
    prId,
    outcome,
    odds: { win: odds.win, warn: odds.warn, fire: odds.fire },
    multiplier: multiplierForOutcome(outcome),
    revealAtSec: addSeconds(state.clock.elapsedSec, revealInSec),
  };
  const rolledPrIds = [...state.v6.vibe.rolledPrIds, prId].slice(
    -V6_TUNING.vibeCheck.maxRolledHistory,
  );
  return {
    state: {
      ...state,
      rng: roll.rngState,
      v6: {
        ...state.v6,
        vibe: { ...state.v6.vibe, pending, rolledPrIds },
      },
    },
    events: [{ type: "VibeCheckStarted", prId, odds: pending.odds, revealInSec }],
  };
}

function computeVibeBonusDollars(state: GameState, outcome: VibeOutcome): Dollars {
  if (outcome === "fire") return dollars(0);
  const cfg = V6_TUNING.vibeCheck;
  const base = Math.max(
    cfg.minPayoutBaseDollars,
    Math.round(effectiveDollarsPerSec(state) * cfg.payoutBaseIncomeSec),
  );
  return dollars(Math.round(base * multiplierForOutcome(outcome)));
}

function applyVibeOutcomeSideEffects(state: GameState, pending: VibeRoll): StepResult {
  const events: DomainEvent[] = [];
  let current = state;
  const pr = current.pipeline.pullRequests.find((item) => item.id === pending.prId);
  if (pr !== undefined) {
    const shipped = shipPullRequest(current, pr);
    current = shipped.state;
    events.push(...shipped.events);
  }
  if (pending.outcome === "warn") {
    const debtRes = applyTechDebtDelta(current, V6_TUNING.vibeCheck.warnDebtDelta);
    current = debtRes.state;
    events.push(...debtRes.events);
  }
  if (pending.outcome === "fire") {
    const broken = breakShipCombo(current);
    current = broken.state;
    events.push(...broken.events);
    if (current.events.activeEvent?.kind !== "incident") {
      const inc = spawnIncident(current, undefined, false);
      current = inc.state;
      events.push(...inc.events);
    }
  }
  return { state: current, events };
}

function nextWinStreak(prev: number, outcome: VibeOutcome): number {
  if (outcome === "win") return prev + 1;
  if (outcome === "fire") return 0;
  return prev;
}

function buildVibeRevealedState(
  state: GameState,
  pending: VibeRoll,
  rngState: GameState["rng"],
  caption: string,
  bonusDollars: Dollars,
): GameState {
  const winStreak = nextWinStreak(state.v6.vibe.winStreak, pending.outcome);
  return {
    ...state,
    rng: rngState,
    currencies: {
      ...state.currencies,
      dollars: addDollars(state.currencies.dollars, bonusDollars),
    },
    v6: {
      ...state.v6,
      vibe: {
        ...state.v6.vibe,
        pending: null,
        winStreak,
        lastOutcome: pending.outcome,
        lastCaption: caption,
        lastPrId: pending.prId,
      },
      stats: {
        ...state.v6.stats,
        vibeWins: state.v6.stats.vibeWins + (pending.outcome === "win" ? 1 : 0),
        vibeWarns: state.v6.stats.vibeWarns + (pending.outcome === "warn" ? 1 : 0),
        vibeFires: state.v6.stats.vibeFires + (pending.outcome === "fire" ? 1 : 0),
      },
    },
  };
}

function isPendingPrStillValid(state: GameState, prId: string): boolean {
  const pr = state.pipeline.pullRequests.find((item) => item.id === prId);
  if (pr === undefined) return false;
  if (pr.stage !== "ci" && pr.stage !== "review") return false;
  return pr.status === "active" || pr.status === "waiting_manual";
}

/** Completes any pending Vibe Check whose 1.2s reveal timer has elapsed. */
export function tickVibeCheck(state: GameState): StepResult {
  const pending = state.v6.vibe.pending;
  if (pending === null || state.clock.elapsedSec < pending.revealAtSec) {
    return { state, events: [] };
  }
  if (!isPendingPrStillValid(state, pending.prId)) {
    return {
      state: { ...state, v6: { ...state.v6, vibe: { ...state.v6.vibe, pending: null } } },
      events: [],
    };
  }
  const captions = VIBE_OUTCOME_CAPTIONS[pending.outcome];
  const capDraw = drawFrom(state.rng, "v6", (rng) => rng.nextInt(0, captions.length - 1));
  const caption = captions[capDraw.value] ?? captions[0] ?? "";
  const bonusDollars = computeVibeBonusDollars(state, pending.outcome);
  const cleared = buildVibeRevealedState(state, pending, capDraw.rngState, caption, bonusDollars);
  const revealEvent: DomainEvent = {
    type: "VibeCheckRevealed",
    prId: pending.prId,
    outcome: pending.outcome,
    multiplier: pending.multiplier,
    caption,
    bonusDollars,
  };
  return mergeResult([revealEvent], applyVibeOutcomeSideEffects(cleared, pending));
}
