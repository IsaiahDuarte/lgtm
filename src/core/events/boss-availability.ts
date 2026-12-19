import { ACT_BOSSES, GAME_ENDINGS } from "../content/act23/bosses-endings";
import type { BossEventDef } from "../content/act23/schemas-act23";
import { DOPAMINE_TUNING } from "../content/dopamine-tuning";
import { countAct2GateTicketsShipped } from "../progression/acts";
import type { GameState } from "../state";

/** Canonical boss ID for the Act 3 finale ("The PR — 10,482 files changed"). */
export const THE_PR_BOSS_ID = "act3_the_pr";

/** Returns true when at least one V1 finale ending has not yet been unlocked in this save. */
export function hasLockedEnding(state: GameState): boolean {
  const unlocked = state.ending?.unlockedEndingIds ?? [];
  return GAME_ENDINGS.some((ending) => !unlocked.includes(ending.id));
}

/** Returns true when the boss's trigger ticket is active, already shipped, or reached via blitz gate. */
export function isBossTicketReached(state: GameState, boss: BossEventDef): boolean {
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
 * after promotion or Job Hop), plus re-opening `act3_the_pr` while an ending is still locked.
 */
export function isBossStartable(state: GameState, boss: BossEventDef): boolean {
  if (!isBossTicketReached(state, boss)) return false;
  if (!state.defeatedBossIds.includes(boss.id)) return true;
  return boss.id === THE_PR_BOSS_ID && hasLockedEnding(state);
}

/** Lists all boss IDs currently eligible to start via `StartBoss` for UI prompts & banners. */
export function getAvailableBossIds(state: GameState): readonly string[] {
  return ACT_BOSSES.filter(
    (boss) => state.boss?.bossId !== boss.id && isBossStartable(state, boss),
  ).map((boss) => boss.id);
}
