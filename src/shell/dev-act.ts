/**
 * Dev-only `?act=2|3` boot fixtures: a realistic fresh Act 2 (Mid level at Bluefin, Act 1 shipped)
 * or Act 3 (Senior at Sprout after the job hop) state, reached through the real core commands
 * (`AdvanceToAct2`, `JobHop`) so every invariant the engine relies on holds. Also used by E2E fixtures.
 */
import { JOB_HOP_PERKS } from "../core/content/act23/bosses-endings";
import { getStoryTicketsForAct } from "../core/content/catalog";
import { CORE_TUNING } from "../core/content/events";
import type { ActNumber } from "../core/domain-types";
import { syncDerivedEconomy } from "../core/economy/income";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { step } from "../core/step";
import { arr, dollars, users, xp } from "../core/units";

/** Perk the Act 3 dev boot accepts (Quill Agent unlocked, the most representative Act 3 start). */
export const DEV_ACT3_PERK_ID = "senior_title";

function withShippedAct(state: GameState, act: ActNumber, budget: number): GameState {
  const shipped = getStoryTicketsForAct(act).map((ticket) => ticket.id);
  return syncDerivedEconomy({
    ...state,
    currencies: {
      ...state.currencies,
      dollars: dollars(budget),
      xp: xp(Math.max(state.currencies.xp, CORE_TUNING.economy.act1PromotionXpRequired)),
    },
    product: { ...state.product, users: users(budget), arr: arr(budget * 12) },
    sprint: {
      ...state.sprint,
      shippedTicketIds: [...state.sprint.shippedTicketIds, ...shipped],
    },
    stats: { ...state.stats, ticketsShipped: state.stats.ticketsShipped + shipped.length },
  });
}

function promoteToAct2(state: GameState): GameState {
  return step(withShippedAct(state, 1, 2_500), { type: "AdvanceToAct2" }).state;
}

function hopToAct3(state: GameState): GameState {
  const offered: GameState = {
    ...withShippedAct(state, 2, 25_000),
    jobHopOffer: {
      fromAct: 2,
      toAct: 3,
      perkChoices: JOB_HOP_PERKS.map((perk) => perk.id),
      offeredAtSec: state.clock.elapsedSec,
    },
  };
  return step(offered, { type: "JobHop", perkId: DEV_ACT3_PERK_ID }).state;
}

/** Fresh seeded state at the start of `act` (Act 1 is the normal new game). */
export function createDevActState(seed: number, act: ActNumber): GameState {
  const base = createInitialState(seed);
  if (act === 1) return base;
  const act2 = promoteToAct2(base);
  return act === 3 ? hopToAct3(act2) : act2;
}
