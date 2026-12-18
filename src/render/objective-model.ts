/**
 * Pure "what's going on?" helpers shared by the Clicker Dock and the 1-line ticket status strip:
 * promotion / boss availability, the live LGTM bounty, tri-state prompt progress, payout preview
 * formatting, and the calm status cue. DOM-free so it runs in Vitest (node).
 */
import { getStoryTicketsForAct } from "../core/content/catalog";
import { CORE_TUNING } from "../core/content/events";
import type { ActiveTicketPreview } from "../core/selectors/selectors";
import {
  effectiveCareerXp,
  getAvailableBossIds,
  getDerivedStats,
} from "../core/selectors/selectors";
import type { GameState } from "../core/state";

const COMPACT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** `$1.2K`-style compact dollars for pops, subtitles and cues. */
export function compactDollars(amount: number): string {
  return `$${COMPACT.format(Math.max(0, amount))}`;
}

/** `1.2K`-style compact integer formatting for user counts. */
export function compactCount(amount: number): string {
  return COMPACT.format(Math.max(0, Math.round(amount)));
}

/** Live LGTM click bounty from core derived stats (2× base + streak bonus). */
export function hunkAcceptBounty(state: GameState): number {
  return getDerivedStats(state).lgtmBountyDollars;
}

/** True once the ticket already has every hunk it needs written (core rejects further prompts). */
export function isTicketFullyPrompted(state: GameState): boolean {
  const { sprint, editor } = state;
  if (sprint.activeTicketId === null) return true;
  return sprint.hunksCommittedInTicket + editor.hunks.length >= sprint.hunksRequiredForTicket;
}

/** Where the active ticket stands, in prompts/hunks: done, generated in editor, and remaining. */
export interface ChangeProgress {
  readonly hasTicket: boolean;
  /** Changes LGTM'd toward the PR (committed + accepted-but-uncommitted). */
  readonly done: number;
  /** Prompts generated so far (committed + live editor hunks, capped at required). */
  readonly generated: number;
  /** Prompts still left to generate before the PR is fully written. */
  readonly remainingPrompts: number;
  readonly required: number;
  /** The change number the next prompt writes. */
  readonly nextWrite: number;
  /** The change number the active hunk is (what LGTM accepts). */
  readonly nextAccept: number;
}

/** Ticket progress in tri-state prompt terms shared by the ticket header and the dock. */
export function changeProgress(state: GameState): ChangeProgress {
  const { sprint, editor } = state;
  const required = Math.max(0, sprint.hunksRequiredForTicket);
  const committed = Math.max(0, sprint.hunksCommittedInTicket);
  const clamp = (value: number): number => Math.max(0, Math.min(required, value));
  const done = clamp(committed + editor.hunksAcceptedSinceLastCommit);
  const generated = clamp(Math.max(done, committed + editor.hunks.length));
  return {
    hasTicket: sprint.activeTicketId !== null && required > 0,
    done,
    generated,
    remainingPrompts: Math.max(0, required - generated),
    required,
    nextWrite: clamp(committed + editor.hunks.length + 1),
    nextAccept: clamp(committed + editor.hunksAcceptedSinceLastCommit + 1),
  };
}

/** `2 of 5 changes → PR` (singular for one-change tickets; kept for backwards compatibility). */
export function changesText(done: number, required: number): string {
  const noun = required === 1 ? "change" : "changes";
  return `${String(done)} of ${String(required)} ${noun} → PR`;
}

/** Subtitle for `Open PR #N` / `Commit & Open PR #N` including projected payout when available. */
export function formatPrReadySub(required: number, preview: ActiveTicketPreview | null): string {
  const ready = required === 1 ? "Prompt ready" : `All ${String(required)} prompts ready`;
  if (preview === null) return `${ready} — send PR to ship`;
  const usersCount = Math.max(0, Math.round(preview.usersGained));
  const noun = usersCount === 1 ? "user" : "users";
  const rate = compactDollars(Math.round(preview.dollarsPerMin));
  return `${ready} · +${compactCount(usersCount)} ${noun}, +${rate}/min`;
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
  return (
    shipped.length >= act1CompletionTickets && effectiveCareerXp(state) >= act1PromotionXpRequired
  );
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
