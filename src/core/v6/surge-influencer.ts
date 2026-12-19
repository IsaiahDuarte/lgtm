import { V6_TUNING } from "../content/v6/tuning-v6";
import { syncDerivedEconomy } from "../economy/income";
import type { DomainEvent } from "../events";
import type { GameState } from "../state";
import type { ActiveSurge, SurgeChoice } from "../state-v6";
import type { StepResult } from "../step-result";
import { addLessons, addUsers, addXp, dollars, lessons, users } from "../units";

function applyInfluencerChoiceEffect(
  state: GameState,
  choice: SurgeChoice,
): { readonly state: GameState; readonly gainedUsers: GameState["product"]["users"] } {
  const cfg = V6_TUNING.surges;
  if (choice === "lean_in") {
    const gainedUsers = users(
      Math.max(
        cfg.influencerLeanInMinUsers,
        Math.round(state.product.users * cfg.influencerLeanInUserPct),
      ),
    );
    const lessonLoss = Math.floor(state.currencies.lessons * cfg.influencerLeanInLessonsLossPct);
    const nextState = syncDerivedEconomy({
      ...state,
      product: { ...state.product, users: addUsers(state.product.users, gainedUsers) },
      currencies: {
        ...state.currencies,
        lessons: lessons(Math.max(0, state.currencies.lessons - lessonLoss)),
      },
    });
    return { state: nextState, gainedUsers };
  }
  const patchedState: GameState = {
    ...state,
    currencies: {
      ...state.currencies,
      xp: addXp(state.currencies.xp, cfg.influencerPatchXp),
      lessons: addLessons(state.currencies.lessons, lessons(cfg.influencerPatchLessons)),
    },
    stats: {
      ...state.stats,
      lifetimeXp: addXp(state.stats.lifetimeXp, cfg.influencerPatchXp),
    },
  };
  return { state: patchedState, gainedUsers: users(0) };
}

/** Resolves an active Influencer Bug surge via `"lean_in"` or `"patch"` (manual or timeout). */
export function applyInfluencerResolution(
  state: GameState,
  active: ActiveSurge,
  choice: SurgeChoice,
  auto: boolean,
): StepResult {
  const applied = applyInfluencerChoiceEffect(state, choice);
  const cleared: GameState = {
    ...applied.state,
    v6: { ...applied.state.v6, surge: { ...applied.state.v6.surge, active: null } },
  };
  const events: DomainEvent[] = [
    { type: "SurgeChoiceMade", surgeId: active.id, choice, auto },
    {
      type: "SurgeEnded",
      surgeId: active.id,
      kind: "influencer_bug",
      usersGained: applied.gainedUsers,
      dollarsGained: dollars(0),
    },
  ];
  return { state: cleared, events };
}
