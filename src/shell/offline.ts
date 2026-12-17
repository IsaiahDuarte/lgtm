import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { step } from "../core/step";
import { dollars, seconds } from "../core/units";
import type { Dollars } from "../core/units";

/** Minimum elapsed offline duration (seconds) required before catch-up runs. */
export const MIN_OFFLINE_CATCHUP_SEC = 30;

/** Maximum offline duration credited on return (8 hours per spec-v1.md §5). */
export const MAX_OFFLINE_CATCHUP_SEC = 8 * 3600;

/** Simulation step chunk size (seconds) used to keep 8 h catch-up fast and bounded. */
export const OFFLINE_CHUNK_SEC = 30;

/** Reduced offline progress rate applied to capped offline duration (spec-v1.md §5). */
export const OFFLINE_RATE_FACTOR = 0.5;

const REMAINDER_EPSILON_SEC = 1e-6;

/** Digest shown in the Squawk catch-up banner when returning from > 30 s offline. */
export interface OfflineCatchUpSummary {
  readonly elapsedOfflineSec: number;
  readonly cappedSec: number;
  readonly dollarsEarned: Dollars;
  readonly unreadMessages: number;
  readonly incidentsHandled: number;
}

/** Result of running chunked core.step() catch-up over elapsed offline time. */
export interface OfflineCatchUpResult {
  readonly state: GameState;
  readonly events: readonly DomainEvent[];
  readonly summary: OfflineCatchUpSummary | null;
}

interface IncidentResolutionResult {
  readonly state: GameState;
  readonly events: readonly DomainEvent[];
  readonly handled: boolean;
}

function autoResolveOfflineIncident(state: GameState): IncidentResolutionResult {
  const active = state.events.activeEvent;
  if (active?.kind !== "incident") {
    return { state, events: [], handled: false };
  }

  let current = state;
  const collected: DomainEvent[] = [];
  for (const line of active.logLines) {
    if (!line.isRootCause || line.tapped) continue;
    const tapRes = step(current, { type: "IncidentTapLogLine", lineIndex: line.index });
    current = tapRes.state;
    collected.push(...tapRes.events);
    if (
      current.events.activeEvent?.kind === "incident" &&
      current.events.activeEvent.phase === "choose_resolution"
    ) {
      break;
    }
  }

  const resolved = step(current, { type: "IncidentChooseResolution", resolution: "rollback" });
  collected.push(...resolved.events);
  const didResolve = resolved.events.some((ev) => ev.type === "IncidentResolved");
  return { state: resolved.state, events: collected, handled: didResolve };
}

function runOfflineChunk(
  state: GameState,
  chunkSec: number,
  events: DomainEvent[],
): { readonly state: GameState; readonly incidentHandled: boolean } {
  const tickRes = step(state, { type: "Tick", dt: seconds(chunkSec) });
  events.push(...tickRes.events);

  if (tickRes.state.events.activeEvent?.kind !== "incident") {
    return { state: tickRes.state, incidentHandled: false };
  }

  const autoRes = autoResolveOfflineIncident(tickRes.state);
  events.push(...autoRes.events);
  return { state: autoRes.state, incidentHandled: autoRes.handled };
}

/**
 * Advances GameState across elapsed offline seconds using chunked core.step() ticks
 * (capped at 8 h with a reduced offline rate factor per spec-v1.md §5 and engineering.md §6).
 * Returns a no-op with `summary: null` when elapsedOfflineSec < 30 or non-finite.
 */
export function computeOfflineCatchUp(
  state: GameState,
  elapsedOfflineSec: number,
): OfflineCatchUpResult {
  if (!Number.isFinite(elapsedOfflineSec) || elapsedOfflineSec < MIN_OFFLINE_CATCHUP_SEC) {
    return { state, events: [], summary: null };
  }

  const cappedSec = Math.min(MAX_OFFLINE_CATCHUP_SEC, elapsedOfflineSec);
  let remainingSec = cappedSec * OFFLINE_RATE_FACTOR;
  let current = state;
  const events: DomainEvent[] = [];
  let incidentsHandled = 0;

  while (remainingSec > REMAINDER_EPSILON_SEC) {
    const chunkSec = Math.min(OFFLINE_CHUNK_SEC, remainingSec);
    const chunk = runOfflineChunk(current, chunkSec, events);
    current = chunk.state;
    if (chunk.incidentHandled) incidentsHandled += 1;
    remainingSec -= chunkSec;
  }

  const dollarsEarned = dollars(Math.max(0, current.currencies.dollars - state.currencies.dollars));
  const unreadMessages = events.filter((ev) => ev.type === "SquawkMessagePosted").length;

  return {
    state: current,
    events,
    summary: {
      elapsedOfflineSec,
      cappedSec,
      dollarsEarned,
      unreadMessages,
      incidentsHandled,
    },
  };
}
