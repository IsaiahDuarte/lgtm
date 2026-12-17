/**
 * Pure "what's going on?" helpers shared by the Clicker Dock and the 1-line ticket status strip:
 * promotion / boss availability, the live LGTM bounty, the ship celebration and the calm status cue
 * (only when relevant: first hunks, reviewing, first ship). DOM-free so it runs in Vitest (node).
 */
import { getStoryTicketsForAct } from "../core/content/catalog";
import { CORE_TUNING } from "../core/content/events";
import { getAvailableBossIds, getDerivedStats } from "../core/selectors/selectors";
import type { GameState } from "../core/state";
import { findActiveHunk, plural } from "./hunk-meta";
import { ticketHeading } from "./pipeline-status-model";

/** Accepts + reviews during which the status strip explains LGTM vs Review. */
export const CHECK_LESSON_HUNKS = 2;

const COMPACT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const SECONDS_PER_MINUTE = 60;

/** `$1.2K`-style compact dollars for pops, subtitles and cues. */
export function compactDollars(amount: number): string {
  return `$${COMPACT.format(Math.max(0, amount))}`;
}

/** Live LGTM click bounty (mirrors core's `hunkAcceptBountyDollars`, which render may not import). */
export function hunkAcceptBounty(state: GameState): number {
  const { hunkAcceptIncomeSeconds, hunkAcceptMinDollars } = CORE_TUNING.economy;
  const scaled = getDerivedStats(state).dollarsPerSec * hunkAcceptIncomeSeconds;
  return Math.max(hunkAcceptMinDollars, Math.round(scaled));
}

/** True once the ticket already has every hunk it needs written (core rejects further prompts). */
export function isTicketFullyPrompted(state: GameState): boolean {
  const { sprint, editor } = state;
  if (sprint.activeTicketId === null) return true;
  return sprint.hunksCommittedInTicket + editor.hunks.length >= sprint.hunksRequiredForTicket;
}

/** Where the active ticket stands, in "changes" (hunks): approved so far and the next ones. */
export interface ChangeProgress {
  readonly hasTicket: boolean;
  /** Changes LGTM'd toward the PR (committed + accepted-but-uncommitted). */
  readonly done: number;
  readonly required: number;
  /** The change number the next prompt writes. */
  readonly nextWrite: number;
  /** The change number the active hunk is (what LGTM accepts). */
  readonly nextAccept: number;
}

/** Ticket progress in plain "change N of M" terms shared by the ticket bar and the dock. */
export function changeProgress(state: GameState): ChangeProgress {
  const { sprint, editor } = state;
  const required = Math.max(0, sprint.hunksRequiredForTicket);
  const committed = Math.max(0, sprint.hunksCommittedInTicket);
  const clamp = (value: number): number => Math.max(0, Math.min(required, value));
  return {
    hasTicket: sprint.activeTicketId !== null && required > 0,
    done: clamp(committed + editor.hunksAcceptedSinceLastCommit),
    required,
    nextWrite: clamp(committed + editor.hunks.length + 1),
    nextAccept: clamp(committed + editor.hunksAcceptedSinceLastCommit + 1),
  };
}

/** `2 of 5 changes → PR` (singular for one-change tickets). */
export function changesText(done: number, required: number): string {
  const noun = required === 1 ? "change" : "changes";
  return `${String(done)} of ${String(required)} ${noun} → PR`;
}

/** `change 3 of 5` */
export function changeOf(index: number, required: number): string {
  return `change ${String(index)} of ${String(required)}`;
}

/** Mirrors core's Act 1 → 2 promotion rule (render may not import core/progression). */
export function canPromoteToAct2(state: GameState): boolean {
  if (state.clock.act !== 1) return false;
  const { shippedTicketIds } = state.sprint;
  const shipped = getStoryTicketsForAct(1).filter((ticket) => shippedTicketIds.includes(ticket.id));
  const { act1CompletionTickets, act1PromotionXpRequired } = CORE_TUNING.economy;
  return shipped.length >= act1CompletionTickets && state.currencies.xp >= act1PromotionXpRequired;
}

/** First startable Act boss while nothing else (boss, event, conflict, offer, cooldown) is running. */
export function availableBossId(state: GameState): string | null {
  const busy =
    state.boss !== null ||
    state.events.activeEvent !== null ||
    state.events.pendingWarning !== null ||
    state.mergeConflict !== null ||
    state.jobHopOffer !== null ||
    state.bossRetryCooldownSec > 0;
  return busy ? null : (getAvailableBossIds(state)[0] ?? null);
}

function judgedCount(state: GameState): number {
  return state.stats.hunksAccepted + state.stats.hunksReviewed;
}

function isSecondZero(state: GameState): boolean {
  return state.clock.act === 1 && state.stats.ticketsShipped === 0 && judgedCount(state) === 0;
}

/** One calm line under the ticket header, or null when the dock label says it all. */
export function statusCue(state: GameState): string | null {
  const active = findActiveHunk(state.editor.hunks);
  if (active?.status === "reviewing") {
    return "Tap the buggy line to squash it (+XP), or mark it clean.";
  }
  if (active && judgedCount(state) < CHECK_LESSON_HUNKS) {
    return `LGTM ships fast (+${compactDollars(hunkAcceptBounty(state))}) · Review hunts bugs (+XP)`;
  }
  if (active) return null;
  if (isSecondZero(state) && state.editor.hunks.length === 0) {
    return "Tap Prompt Code: the AI writes each change, you LGTM it, a PR ships it to users.";
  }
  if (
    state.clock.act === 1 &&
    state.stats.ticketsShipped === 0 &&
    state.editor.hunksAcceptedSinceLastCommit > 0
  ) {
    return "Commit and open a PR to ship it to users.";
  }
  return null;
}

/** One-line celebration after a ticket ships: users gained, income now, escaped bugs. */
export function shipCue(
  ticketId: string,
  usersGained: number,
  escapedBugs: number,
  dollarsPerSec: number,
): string {
  const heading = ticketHeading(ticketId);
  const tid = heading === null ? "" : ` ${heading.split(" ")[0] ?? ""}`;
  const rate = `${compactDollars(dollarsPerSec * SECONDS_PER_MINUTE)}/min`;
  const bugs = escapedBugs > 0 ? ` ${plural(escapedBugs, "bug")} slipped into prod.` : "";
  return `Shipped${tid}! +${COMPACT.format(Math.max(0, usersGained))} users, now earning ${rate}.${bugs}`;
}
