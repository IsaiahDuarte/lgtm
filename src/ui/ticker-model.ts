/**
 * Pure selection model for the one-line Squawk Comedy Ticker (spec §1.6): which posted message
 * becomes the next "fresh" line. Deterministic and DOM-free (no core change):
 * - eligible: `#general` / `#random` / `#incidents`, never DMs, never the player's own lines;
 * - every Nth eligible message is picked, with N cycling 3 → 5 → 4 → 3 …;
 * - reactive lines (`reactive: true`: streaks, purchases, milestones, story beats) always qualify;
 * - at least 6 s between fresh lines, and muted during takeovers and Flow State (the newest pick
 *   waits as `pending` and shows once the gap or mute clears).
 */
import type { DomainEvent } from "../core/events";
import type { SquawkChannelId, SquawkMessage } from "../core/squawk-types";
import type { GameState } from "../core/state";

/** Public channels the ticker reads. */
export const TICKER_CHANNELS: readonly SquawkChannelId[] = ["general", "random", "incidents"];
/** Show every Nth eligible message, cycling through these N. */
export const TICKER_CADENCE: readonly number[] = [3, 5, 4];
/** Minimum seconds of game time between two fresh lines. */
export const TICKER_MIN_GAP_SEC = 6;
/** How long a new line stays in the bright `fresh` state before going `idle`. */
export const TICKER_FRESH_MS = 5000;

export interface TickerLine {
  readonly channelId: SquawkChannelId;
  readonly message: SquawkMessage;
}

export interface TickerCursor {
  readonly sincePick: number;
  readonly cadenceIndex: number;
  readonly pending: TickerLine | null;
  readonly lastShownAtSec: number | null;
}

export const INITIAL_TICKER_CURSOR: TickerCursor = {
  sincePick: 0,
  cadenceIndex: 0,
  pending: null,
  lastShownAtSec: null,
};

export interface TickerStep {
  readonly cursor: TickerCursor;
  readonly fresh: TickerLine | null;
}

/** The row appears after the first ticket ever ships (never at second 0). */
export function isTickerRevealed(state: GameState): boolean {
  return state.stats.ticketsShipped + state.stats.careerTicketsShipped >= 1;
}

/** Muted while a takeover owns the editor or Flow State runs: the line stays idle. */
export function isTickerMuted(state: GameState): boolean {
  if (state.flow.activeRemainingSec > 0) return true;
  if (state.mergeConflict !== null || state.boss !== null || state.v6.rewrite !== null) return true;
  return state.events.activeEvent?.kind === "incident";
}

function isEligibleChannel(channelId: SquawkChannelId): boolean {
  return TICKER_CHANNELS.includes(channelId);
}

function findLine(state: GameState, channelId: SquawkChannelId, messageId: string) {
  if (!isEligibleChannel(channelId)) return null;
  const message = state.squawk.channels[channelId]?.messages.find((item) => item.id === messageId);
  if (message === undefined || message.sender === "player") return null;
  return { channelId, message };
}

function cadenceAt(index: number): number {
  return TICKER_CADENCE[index % TICKER_CADENCE.length] ?? 1;
}

function considerPosted(cursor: TickerCursor, line: TickerLine, isReactive: boolean): TickerCursor {
  if (isReactive) return { ...cursor, pending: line };
  const sincePick = cursor.sincePick + 1;
  if (sincePick < cadenceAt(cursor.cadenceIndex)) return { ...cursor, sincePick };
  const cadenceIndex = (cursor.cadenceIndex + 1) % TICKER_CADENCE.length;
  return { ...cursor, sincePick: 0, cadenceIndex, pending: line };
}

function isGapOpen(cursor: TickerCursor, nowSec: number): boolean {
  return cursor.lastShownAtSec === null || nowSec - cursor.lastShownAtSec >= TICKER_MIN_GAP_SEC;
}

/** Folds one update's events into the cursor and returns the line to show fresh (if any). */
export function advanceTicker(
  state: GameState,
  events: readonly DomainEvent[],
  cursor: TickerCursor,
): TickerStep {
  let next = cursor;
  for (const event of events) {
    if (event.type !== "SquawkMessagePosted") continue;
    const line = findLine(state, event.channelId, event.messageId);
    if (line === null) continue;
    next = considerPosted(next, line, event.reactive === true || line.message.reactive === true);
  }
  const nowSec = state.clock.elapsedSec;
  if (next.pending === null || isTickerMuted(state) || !isGapOpen(next, nowSec)) {
    return { cursor: next, fresh: null };
  }
  return { cursor: { ...next, pending: null, lastShownAtSec: nowSec }, fresh: next.pending };
}

/** Newest eligible message across the ticker channels: the quiet seed line once revealed. */
export function latestTickerLine(state: GameState): TickerLine | null {
  let best: TickerLine | null = null;
  for (const channelId of TICKER_CHANNELS) {
    const messages = state.squawk.channels[channelId]?.messages ?? [];
    const message = messages.findLast((item) => item.sender !== "player");
    if (message === undefined) continue;
    if (best === null || message.createdAtSec > best.message.createdAtSec) {
      best = { channelId, message };
    }
  }
  return best;
}

/** Spoken name of the ticker button. */
export function tickerAriaLabel(who: string, channelId: SquawkChannelId, text: string): string {
  return `Squawk, ${who} in ${channelId}: ${text}. Open channel`;
}
