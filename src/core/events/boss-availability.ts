import { ACT_BOSSES, GAME_ENDINGS } from "../content/act23/bosses-endings";
import { ENDLESS_BOSSES } from "../content/act23/bosses-endless";
import type { BossEventDef } from "../content/act23/schemas-act23";
import { DOPAMINE_TUNING } from "../content/dopamine-tuning";
import { countAct2GateTicketsShipped } from "../progression/acts";
import type { GameState } from "../state";
import { hunkCount } from "../units";

/** Canonical boss ID for the Act 3 finale ("The PR — 10,482 files changed"). */
export const THE_PR_BOSS_ID = "act3_the_pr";

/** Canonical boss ID for the Act 1 climax ("Quarter-end Demo"). */
export const Q4_DEMO_BOSS_ID = "act1_quarter_end_demo";

/** Number of shipped Endless tickets between rotating Endless boss encounters. */
export const ENDLESS_BOSS_SHIP_CADENCE = 12;

const Q4_DEMO_AUTO_TRIGGER_FRACTION = 0.35;
const Q4_DEMO_TICKET_BOOST_FRACTION = 0.5;

/** Returns true when Act 1 Q4 Demo boss should auto-trigger to fill the pre-promotion sprint. */
export function shouldAutoTriggerQ4Demo(state: GameState, boss: BossEventDef): boolean {
  if (boss.id !== Q4_DEMO_BOSS_ID || state.bossRetryCooldownSec > 0) return false;
  if (state.sprint.activeTicketId !== boss.triggerTicketId) return false;
  return (
    state.sprint.hunksCommittedInTicket >=
    Math.floor(state.sprint.hunksRequiredForTicket * Q4_DEMO_AUTO_TRIGGER_FRACTION)
  );
}

/** Computes post-victory sprint boost when defeating Q4 Demo on t-20-q4-demo-polish. */
export function sprintWithQ4DemoBoost(
  state: GameState,
  bossDef: BossEventDef,
): GameState["sprint"] {
  if (bossDef.id !== Q4_DEMO_BOSS_ID || state.sprint.activeTicketId !== bossDef.triggerTicketId) {
    return state.sprint;
  }
  const boost = Math.ceil(state.sprint.hunksRequiredForTicket * Q4_DEMO_TICKET_BOOST_FRACTION);
  return {
    ...state.sprint,
    hunksCommittedInTicket: hunkCount(
      Math.min(state.sprint.hunksRequiredForTicket, state.sprint.hunksCommittedInTicket + boost),
    ),
  };
}

/** Returns true when at least one V1 finale ending has not yet been unlocked in this save. */
export function hasLockedEnding(state: GameState): boolean {
  const unlocked = state.ending?.unlockedEndingIds ?? [];
  return GAME_ENDINGS.some((ending) => !unlocked.includes(ending.id));
}

/** Returns true when the boss's trigger ticket is active, already shipped, or reached via blitz gate. */
export function isBossTicketReached(state: GameState, boss: BossEventDef): boolean {
  if (boss.endlessRepeatable === true) return state.ending?.endlessActive === true;
  if (boss.act < state.clock.act) return true;
  if (boss.act > state.clock.act) return false;
  if (
    boss.act === 2 &&
    boss.positionInAct === "climax" &&
    (state.jobHopOffer !== null ||
      countAct2GateTicketsShipped(state) >= DOPAMINE_TUNING.layoffBlitz.act2ClimaxBossGateTickets)
  ) {
    return true;
  }
  return (
    state.sprint.activeTicketId === boss.triggerTicketId ||
    state.sprint.shippedTicketIds.includes(boss.triggerTicketId)
  );
}

/**
 * Returns true when a boss may be started via `StartBoss`.
 * Includes undefeated bosses whose trigger ticket was reached (including earlier-act bosses
 * after promotion or Job Hop), re-opening `act3_the_pr` while an ending is still locked,
 * and dedicated Endless bosses once Endless mode is active.
 */
export function isBossStartable(state: GameState, boss: BossEventDef): boolean {
  if (!isBossTicketReached(state, boss)) return false;
  if (boss.endlessRepeatable === true) return state.ending?.endlessActive === true;
  if (!state.defeatedBossIds.includes(boss.id)) return true;
  return boss.id === THE_PR_BOSS_ID && hasLockedEnding(state);
}

/** Returns the next Endless boss due to auto-spawn once shipped count crosses cadence, or undefined. */
export function nextDueEndlessBoss(state: GameState): BossEventDef | undefined {
  if (state.ending?.endlessActive !== true) return undefined;
  if (state.stats.ticketsShipped < state.v9.endless.nextEndlessBossAtShipCount) return undefined;
  return ENDLESS_BOSSES[state.v9.endless.endlessBossIndex % ENDLESS_BOSSES.length];
}

/** Lists all boss IDs currently eligible to start via `StartBoss` for UI prompts & banners. */
export function getAvailableBossIds(state: GameState): readonly string[] {
  const pool: readonly BossEventDef[] =
    state.ending?.endlessActive === true ? [...ACT_BOSSES, ...ENDLESS_BOSSES] : ACT_BOSSES;
  return pool
    .filter((boss) => state.boss?.bossId !== boss.id && isBossStartable(state, boss))
    .map((boss) => boss.id);
}
