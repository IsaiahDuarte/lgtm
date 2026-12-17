/**
 * Pure "what's going on?" helpers shared by the Clicker Dock and the 1-line ticket status strip:
 * promotion / boss availability, the live LGTM bounty, tri-state prompt progress, payout preview
 * formatting, and the calm status cue. DOM-free so it runs in Vitest (node).
 */
import { getStoryTicketsForAct } from "../core/content/catalog";
import { CORE_TUNING } from "../core/content/events";
import type { ActiveTicketPreview } from "../core/selectors/selectors";
import { getAvailableBossIds, getDerivedStats } from "../core/selectors/selectors";
import type { GameState } from "../core/state";
import { findActiveHunk } from "./hunk-meta";

/** Accepts + reviews during which the status strip explains LGTM vs AI Review. */
export const CHECK_LESSON_HUNKS = 2;
/** Max ticket size rendered as discrete segmented prompt pips (larger uses dual-fill meter). */
export const MAX_PROMPT_PIPS = 12;

const COMPACT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** `$1.2K`-style compact dollars for pops, subtitles and cues. */
export function compactDollars(amount: number): string {
  return `$${COMPACT.format(Math.max(0, amount))}`;
}

/** `1.2K`-style compact integer formatting for user counts. */
export function compactCount(amount: number): string {
  return COMPACT.format(Math.max(0, Math.round(amount)));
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

/** Crisp prompt counter: `2/5 prompts · 3 left` → `4/5 done · 1 to LGTM` → `5/5 ready → Open PR`. */
export function promptProgressText(progress: ChangeProgress): string {
  const { done, required, remainingPrompts } = progress;
  if (done >= required) return `${String(required)}/${String(required)} ready → Open PR`;
  if (remainingPrompts === 0) {
    const toJudge = Math.max(1, required - done);
    return `${String(done)}/${String(required)} done · ${String(toJudge)} to LGTM`;
  }
  const noun = required === 1 ? "prompt" : "prompts";
  return `${String(done)}/${String(required)} ${noun} · ${String(remainingPrompts)} left`;
}

/** Formatted desktop & compact phone payout strings for the active ticket header. */
export interface PayoutPreviewCopy {
  readonly desktopLead: string;
  readonly desktopRate: string;
  readonly compactLead: string;
  readonly compactRate: string;
  readonly isFridayDeploy: boolean;
  readonly ariaLabel: string;
}

/** Formats `ActiveTicketPreview` for desktop (`Ships for +4 users · +$10/min`) and 360px phone. */
export function formatPayoutPreview(preview: ActiveTicketPreview): PayoutPreviewCopy {
  const usersCount = Math.max(0, Math.round(preview.usersGained));
  const usersText = compactCount(usersCount);
  const userNoun = usersCount === 1 ? "user" : "users";
  const rateDollars = compactDollars(Math.round(preview.dollarsPerMin));
  const friNote = preview.isFridayDeploy ? " (2× Friday Deploys)" : "";
  return {
    desktopLead: `Ships for +${usersText} ${userNoun} · `,
    desktopRate: `+${rateDollars}/min`,
    compactLead: `→ +${usersText}u · `,
    compactRate: `+${rateDollars}/m`,
    isFridayDeploy: preview.isFridayDeploy,
    ariaLabel: `Ships for +${usersText} ${userNoun}, +${rateDollars} per minute${friNote}`,
  };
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
    const bounty = compactDollars(hunkAcceptBounty(state));
    return `LGTM ships now (+${bounty}) · AI Review scans for bugs (+XP) · or tap a buggy line`;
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
