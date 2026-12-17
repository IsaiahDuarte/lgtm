import { ACT1_MODELS } from "../content/models";
import type { DomainEvent } from "../events";
import { effectiveDollarsPerSec, effectiveTokenCap, effectiveTokenRefillPerSec } from "../formulas";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import type { StepResult } from "../step-result";
import { addDollars, addTokensClamped, dollars, tokens } from "../units";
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

/** Unlocks model availability entries when ticket thresholds are met and posts model-drop Squawk. */
export function syncAvailableModels(state: GameState): StepResult {
  let current = state;
  const events: DomainEvent[] = [];

  for (const model of ACT1_MODELS) {
    if (current.model.availableModelIds.includes(model.id)) continue;
    if (current.stats.ticketsShipped < model.unlockAfterTickets) continue;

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

/** Advances passive income, token refill, rollback expiry, model drops, and milestones on Tick. */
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

  const accrued: GameState = {
    ...synced,
    currencies: {
      ...synced.currencies,
      tokens: addTokensClamped(synced.currencies.tokens, gainedTokens, synced.currencies.tokenCap),
      dollars: addDollars(synced.currencies.dollars, gainedDollars),
    },
  };

  const models = syncAvailableModels(accrued);
  const milestones = checkMilestones(models.state);
  return {
    state: milestones.state,
    events: [...models.events, ...milestones.events],
  };
}
