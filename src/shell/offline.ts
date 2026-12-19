import { applyOfflineCatchup } from "../core/events/offline";
import type { OfflineAgentReport } from "../core/events/offline";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { seconds } from "../core/units";
import type { Dollars } from "../core/units";

export type { OfflineAgentReport } from "../core/events/offline";

/** Minimum elapsed offline duration (seconds) required before catch-up runs. */
export const MIN_OFFLINE_CATCHUP_SEC = 30;

/** Maximum offline duration credited on return (8 hours per spec-v1.md §5). */
export const MAX_OFFLINE_CATCHUP_SEC = 8 * 3600;

/** Digest shown in the "While you were away" notice when returning from > 30 s offline. */
export interface OfflineCatchUpSummary {
  readonly elapsedOfflineSec: number;
  readonly cappedSec: number;
  readonly dollarsEarned: Dollars;
  readonly unreadMessages: number;
  /** Incidents the On-Call Bot rolled back while you were away (0 without `oncall_bot`). */
  readonly incidentsHandled: number;
  /** Incidents nobody was paged for (no On-Call Bot): they cost users instead. */
  readonly incidentsUnhandled: number;
  readonly usersLost: number;
  /** Optional structured offline autonomous agent shipping report (V6 P1-7). */
  readonly agent?: OfflineAgentReport | null;
}

/** Result of applying offline catch-up to a loaded save. */
export interface OfflineCatchUpResult {
  readonly state: GameState;
  readonly events: readonly DomainEvent[];
  readonly summary: OfflineCatchUpSummary | null;
}

/**
 * Applies offline progress on return (spec-v1.md §5, §6a) by delegating to core
 * `applyOfflineCatchup`: capped at 8 h, reduced-rate revenue, offline incidents cost users unless
 * the On-Call Bot (`oncall_bot`) is owned. No simulation ticks run, so an Act boss is never started,
 * advanced or expired while the player is away, and an incident open at save time waits for the
 * player (nothing is auto-resolved outside core's On-Call Bot rules). Returns a no-op with `summary: null` when elapsedOfflineSec < 30 or non-finite.
 */
export function computeOfflineCatchUp(
  state: GameState,
  elapsedOfflineSec: number,
): OfflineCatchUpResult {
  if (!Number.isFinite(elapsedOfflineSec) || elapsedOfflineSec < MIN_OFFLINE_CATCHUP_SEC) {
    return { state, events: [], summary: null };
  }
  const cappedSec = Math.min(MAX_OFFLINE_CATCHUP_SEC, elapsedOfflineSec);
  const caught = applyOfflineCatchup(state, seconds(cappedSec));
  const { summary } = caught;
  return {
    state: caught.state,
    events: caught.events,
    summary: {
      elapsedOfflineSec,
      cappedSec,
      dollarsEarned: summary.dollarsEarned,
      unreadMessages: summary.unreadCount,
      incidentsHandled: summary.autoRolledBack ? summary.incidentCount : 0,
      incidentsUnhandled: summary.autoRolledBack ? 0 : summary.incidentCount,
      usersLost: summary.usersLost,
      ...(summary.agent !== undefined ? { agent: summary.agent } : {}),
    },
  };
}
