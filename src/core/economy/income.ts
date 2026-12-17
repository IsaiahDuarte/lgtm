import { ALL_MODELS } from "../content/catalog";
import type { DomainEvent } from "../events";
import { effectiveDollarsPerSec, effectiveTokenCap, effectiveTokenRefillPerSec } from "../formulas";
import { effectiveMentorTheoXpPerSec } from "../formulas-v1";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import type { StepResult } from "../step-result";
import { addDollars, addTokensClamped, addXp, dollars, tokens, xp } from "../units";
import type { Seconds } from "../units";
import { checkMilestones } from "./milestones";

/** Synchronizes derived token cap, token refill rate, and passive dollars/sec on state. */
export function syncDerivedEconomy(state: GameState): GameState {
  const tokenCap = effectiveTokenCap(state);
  const tokenRefillPerSec = effectiveTokenRefillPerSec(state);
  const dollarsPerSec = effectiveDollarsPerSec(state);
  const clampedTokens = tokens(Math.min(tokenCap, Math.max(0, state.currencies.tokens)));
  return {
    ...state,
    currencies: {
      ...state.currencies,
      tokens: clampedTokens,
      tokenCap,
      tokenRefillPerSec,
    },
    product: {
      ...state.product,
      dollarsPerSec,
    },
  };
}

/** Unlocks model availability entries for the current act when ticket thresholds are met. */
export function syncAvailableModels(state: GameState): StepResult {
  let current = state;
  const events: DomainEvent[] = [];
  const careerTickets = Math.max(current.stats.ticketsShipped, current.stats.careerTicketsShipped);

  for (const model of ALL_MODELS) {
    if (model.act > current.clock.act) continue;
    if (current.model.availableModelIds.includes(model.id)) continue;
    if (careerTickets < model.unlockAfterTickets) continue;

    current = {
      ...current,
      model: {
        ...current.model,
        availableModelIds: [...current.model.availableModelIds, model.id],
      },
    };
    const sq = triggerSquawk(current, { kind: "model_drop", modelId: model.id });
    current = sq.state;
    events.push(...sq.events);
  }

  return { state: current, events };
}

/** Advances passive income, Mentor Theo XP, token refill, rollback expiry, model drops, and milestones. */
export function tickEconomy(state: GameState, dt: Seconds): StepResult {
  const activeRollbacks = state.prod.rolledBack.filter(
    (entry) => entry.untilSec > state.clock.elapsedSec,
  );
  const afterRollback: GameState =
    activeRollbacks.length === state.prod.rolledBack.length
      ? state
      : { ...state, prod: { ...state.prod, rolledBack: activeRollbacks } };

  const synced = syncDerivedEconomy(afterRollback);
  const gainedTokens = tokens(synced.currencies.tokenRefillPerSec * dt);
  const gainedDollars = dollars(synced.product.dollarsPerSec * dt);
  const passiveXpPerSec = effectiveMentorTheoXpPerSec(synced);
  const nextXp =
    passiveXpPerSec > 0
      ? addXp(synced.currencies.xp, xp(passiveXpPerSec * dt))
      : synced.currencies.xp;

  const peakDollarsPerSec =
    synced.product.dollarsPerSec > synced.stats.peakDollarsPerSec
      ? synced.product.dollarsPerSec
      : synced.stats.peakDollarsPerSec;
  const accrued: GameState = {
    ...synced,
    currencies: {
      ...synced.currencies,
      tokens: addTokensClamped(synced.currencies.tokens, gainedTokens, synced.currencies.tokenCap),
      dollars: addDollars(synced.currencies.dollars, gainedDollars),
      xp: nextXp,
    },
    stats:
      peakDollarsPerSec === synced.stats.peakDollarsPerSec
        ? synced.stats
        : { ...synced.stats, peakDollarsPerSec },
  };

  const models = syncAvailableModels(accrued);
  const milestones = checkMilestones(models.state);
  return {
    state: milestones.state,
    events: [...models.events, ...milestones.events],
  };
}
