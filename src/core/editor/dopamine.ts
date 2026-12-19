import { DOPAMINE_TUNING } from "../content/dopamine-tuning";
import { CORE_TUNING } from "../content/events";
import { ONE_SHOT_CAPTIONS } from "../content/v6/v6-copy";
import type { TicketId } from "../domain-types";
import type { DomainEvent } from "../events";
import {
  comboMultiplierForCount,
  effectiveComboMultiplier,
  effectiveHunkCreditExact,
  hunkAcceptBountyDollars,
  hunkCreditForAccept,
} from "../formulas";
import { cleanShipJackpotBaseDollars } from "../formulas-v1";
import { effectiveV6CritChance, effectiveV6OneShotChance } from "../formulas-v6";
import { isTutorialIntroCompleted } from "../progression/tutorial";
import { drawFrom } from "../rng";
import type { GameState } from "../state";
import type { StepResult } from "../step-result";
import { addDollars, addXp, dollars, hunkCount, xp } from "../units";
import type { Dollars, HunkCount, Ratio, Xp } from "../units";

function neededForNextCommit(state: GameState): number {
  const remaining = Math.max(
    1,
    state.sprint.hunksRequiredForTicket - state.sprint.hunksCommittedInTicket,
  );
  return Math.min(CORE_TUNING.commit.hunksPerCommit, remaining);
}

/** Outcome of rolling Ship Streak combo, 10x Engineer Crit, and One-Shot Jackpot on hunk accept. */
export interface AcceptDopamineOutcome {
  readonly state: GameState;
  readonly totalBountyDollars: Dollars;
  readonly bonusXp: Xp;
  readonly creditGranted: HunkCount;
  readonly events: readonly DomainEvent[];
}

/** Increments Ship Streak combo, updates bestCombo, and emits ComboChanged on tier-up. */
export function incrementShipCombo(state: GameState): StepResult {
  const prevCount = state.editor.comboCount;
  const nextCount = prevCount + 1;
  const prevMult = comboMultiplierForCount(prevCount);
  const nextMult = comboMultiplierForCount(nextCount);
  const nextState: GameState = {
    ...state,
    editor: { ...state.editor, comboCount: nextCount },
    stats: { ...state.stats, bestCombo: Math.max(state.stats.bestCombo, nextCount) },
  };
  const events: DomainEvent[] =
    nextMult > prevMult
      ? [{ type: "ComboChanged", comboCount: nextCount, multiplier: nextMult, broken: false }]
      : [];
  return { state: nextState, events };
}

/** Resets Ship Streak combo to 0 and emits ComboChanged (broken: true) if a combo was active. */
export function breakShipCombo(state: GameState): StepResult {
  if (state.editor.comboCount <= 0) return { state, events: [] };
  return {
    state: { ...state, editor: { ...state.editor, comboCount: 0 } },
    events: [{ type: "ComboChanged", comboCount: 0, multiplier: 1, broken: true }],
  };
}

function canRollOneShot(state: GameState): boolean {
  return (
    isTutorialIntroCompleted(state) &&
    state.stats.careerTicketsShipped >= DOPAMINE_TUNING.oneShot.minCareerTicketsShipped &&
    state.sprint.activeTicketId !== null
  );
}

function payoutBasisDollars(state: GameState, baseBounty: Dollars): Dollars {
  return baseBounty > 0 ? baseBounty : hunkAcceptBountyDollars(state, true);
}

interface OneShotAttempt {
  readonly state: GameState;
  readonly outcome: AcceptDopamineOutcome | null;
}

function tryRollOneShot(
  state: GameState,
  hunkId: string,
  baseBounty: Dollars,
  baseCredit: number,
  prefixEvents: readonly DomainEvent[],
): OneShotAttempt {
  if (!canRollOneShot(state)) return { state, outcome: null };
  const oneShotChance = effectiveV6OneShotChance(state, DOPAMINE_TUNING.oneShot.chance);
  const roll = drawFrom(state.rng, "dopamine", (rng) => rng.nextChance(oneShotChance));
  const withRng: GameState = { ...state, rng: roll.rngState };
  if (!roll.value) return { state: withRng, outcome: null };

  const credit = hunkCount(
    Math.max(baseCredit, DOPAMINE_TUNING.oneShot.creditAmount, neededForNextCommit(withRng)),
  );
  const totalBounty = dollars(
    Math.round(payoutBasisDollars(withRng, baseBounty) * DOPAMINE_TUNING.oneShot.cashMultiplier),
  );
  const caption =
    ONE_SHOT_CAPTIONS[withRng.nextEntitySeq % ONE_SHOT_CAPTIONS.length] ?? ONE_SHOT_CAPTIONS[0];
  const event: DomainEvent = {
    type: "OneShotLanded",
    hunkId,
    creditGranted: credit,
    bonusDollars: totalBounty,
    ...(caption !== undefined ? { caption } : {}),
  };
  return {
    state: withRng,
    outcome: {
      state: withRng,
      totalBountyDollars: totalBounty,
      bonusXp: DOPAMINE_TUNING.oneShot.bonusXp,
      creditGranted: credit,
      events: [...prefixEvents, event],
    },
  };
}

function computeCritBountyDollars(state: GameState, baseBounty: Dollars): Dollars {
  if (baseBounty > 0) {
    return dollars(Math.round(baseBounty * DOPAMINE_TUNING.crit.cashMultiplier));
  }
  const basis = Math.max(1, hunkAcceptBountyDollars(state, true));
  return dollars(Math.round(basis * DOPAMINE_TUNING.crit.reviewCashMultiplier));
}

function resolveCritRoll(
  state: GameState,
  critChance: Ratio,
): { readonly state: GameState; readonly didCrit: boolean; readonly primed: boolean } {
  if (state.v6.quirks.critPrimed) {
    return {
      state: {
        ...state,
        v6: { ...state.v6, quirks: { ...state.v6.quirks, critPrimed: false } },
      },
      didCrit: true,
      primed: true,
    };
  }
  const chance = effectiveV6CritChance(state, critChance);
  const roll = drawFrom(state.rng, "dopamine", (rng) => rng.nextChance(chance));
  return { state: { ...state, rng: roll.rngState }, didCrit: roll.value, primed: false };
}

function rollCritOrNormal(
  state: GameState,
  hunkId: string,
  baseBounty: Dollars,
  baseCredit: number,
  critChance: Ratio,
  prefixEvents: readonly DomainEvent[],
): AcceptDopamineOutcome {
  const rolled = resolveCritRoll(state, critChance);
  const withRng = rolled.state;
  if (!rolled.didCrit) {
    return {
      state: withRng,
      totalBountyDollars: baseBounty,
      bonusXp: xp(0),
      creditGranted: hunkCount(baseCredit),
      events: prefixEvents,
    };
  }
  const credit = hunkCount(baseCredit * DOPAMINE_TUNING.crit.creditMultiplier);
  const totalBounty = computeCritBountyDollars(withRng, baseBounty);
  const event: DomainEvent = {
    type: "HunkCritted",
    hunkId,
    bonusDollars: totalBounty,
    creditGranted: credit,
    comboCount: withRng.editor.comboCount,
    ...(rolled.primed ? { primed: true } : {}),
  };
  return {
    state: withRng,
    totalBountyDollars: totalBounty,
    bonusXp: DOPAMINE_TUNING.crit.bonusXp,
    creditGranted: credit,
    events: [...prefixEvents, event],
  };
}

/**
 * Applies Ship Streak combo increment and rolls One-Shot Jackpot / 10x Engineer Crit on hunk accept.
 * Tutorial hunks (before Act 1 ticket 1 completes) skip random crit/one-shot variance for crisp onboarding.
 */
export function resolveAcceptDopamine(
  state: GameState,
  hunkId: string,
  baseBounty: Dollars,
  allowCrit = true,
  critChance: Ratio = DOPAMINE_TUNING.crit.chance,
): AcceptDopamineOutcome {
  const baseCredit = hunkCreditForAccept(
    effectiveHunkCreditExact(state),
    state.stats.hunksAccepted,
  );
  const comboRes = incrementShipCombo(state);
  if (!allowCrit || !isTutorialIntroCompleted(comboRes.state)) {
    return {
      state: comboRes.state,
      totalBountyDollars: baseBounty,
      bonusXp: xp(0),
      creditGranted: hunkCount(baseCredit),
      events: comboRes.events,
    };
  }
  const oneShot = comboRes.state.v6.quirks.critPrimed
    ? { state: comboRes.state, outcome: null }
    : tryRollOneShot(comboRes.state, hunkId, baseBounty, baseCredit, comboRes.events);
  if (oneShot.outcome !== null) return oneShot.outcome;
  return rollCritOrNormal(
    oneShot.state,
    hunkId,
    baseBounty,
    baseCredit,
    critChance,
    comboRes.events,
  );
}

function pickJackpotMultiplier(rngState: GameState["rng"]): {
  readonly multiplier: number;
  readonly rngState: GameState["rng"];
} {
  const tiers = DOPAMINE_TUNING.shipJackpot.tiers;
  const totalWeight = tiers.reduce((sum, tier) => sum + tier.weight, 0);
  const draw = drawFrom(rngState, "dopamine", (rng) => rng.nextInt(0, totalWeight - 1));
  let cursor = draw.value;
  for (const tier of tiers) {
    if (cursor < tier.weight) return { multiplier: tier.multiplier, rngState: draw.rngState };
    cursor -= tier.weight;
  }
  return { multiplier: tiers[0]?.multiplier ?? 2, rngState: draw.rngState };
}

/**
 * Rolls a Clean Ship Jackpot when shipping a ticket with 0 escaped bugs and combo >= x3.0.
 * Pays weighted x2/x3/x5/x10 ship cash bonus and emits ShipJackpot.
 */
export function maybeRollCleanShipJackpot(
  state: GameState,
  ticketId: TicketId,
  escapedBugCount: number,
): StepResult {
  if (escapedBugCount > 0) return { state, events: [] };
  if (effectiveComboMultiplier(state) < DOPAMINE_TUNING.shipJackpot.minComboMultiplier) {
    return { state, events: [] };
  }
  const pick = pickJackpotMultiplier(state.rng);
  const bonusDollars = dollars(Math.round(cleanShipJackpotBaseDollars(state) * pick.multiplier));
  const bonusXp = DOPAMINE_TUNING.shipJackpot.bonusXp;
  const nextState: GameState = {
    ...state,
    rng: pick.rngState,
    currencies: {
      ...state.currencies,
      dollars: addDollars(state.currencies.dollars, bonusDollars),
      xp: addXp(state.currencies.xp, bonusXp),
    },
    stats: {
      ...state.stats,
      lifetimeXp: addXp(state.stats.lifetimeXp, bonusXp),
    },
  };
  return {
    state: nextState,
    events: [{ type: "ShipJackpot", ticketId, multiplier: pick.multiplier, bonusDollars }],
  };
}
