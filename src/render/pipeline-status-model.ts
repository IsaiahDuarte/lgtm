/**
 * Pure presentation model for the sprint bar, the Open PR affordance and the Review Queue
 * (no DOM, so it runs under Vitest in node).
 */
import { ACT1_TICKETS } from "../core/content/tickets";
import { getAct1Model } from "../core/content/models";
import type { CodeLine, PullRequest, QueuedReviewItem, TicketId } from "../core/domain-types";
import type { GameState, SprintState } from "../core/state";
import { STAGE_COLUMNS, columnForStage, formatShortDuration, prNumber } from "./pipeline-model";
import type { StageColumnId } from "./pipeline-model";

/** Past this many hunks the segmented bar becomes a continuous meter. */
export const MAX_SPRINT_SEGMENTS = 12;

/** Token cost assumed when the active model is unknown to Act 1 content. */
const FALLBACK_TOKEN_COST = 1;

interface TicketSummary {
  readonly number: number;
  readonly title: string;
}

const TICKETS_BY_ID: ReadonlyMap<string, TicketSummary> = new Map(
  ACT1_TICKETS.map((ticket) => [ticket.id, { number: ticket.number, title: ticket.title }]),
);

/** "#7 Approve claims" for a known ticket id, or null when content does not know it. */
export function ticketHeading(ticketId: TicketId): string | null {
  const ticket = TICKETS_BY_ID.get(ticketId);
  return ticket ? `#${String(ticket.number)} ${ticket.title}` : null;
}

export interface SprintModel {
  readonly hasTicket: boolean;
  readonly segmentCount: number;
  readonly segmentsOn: number;
  readonly useMeter: boolean;
  readonly progress: number;
  readonly countText: string;
  readonly etaText: string;
  readonly ariaLabel: string;
}

function shippedText(count: number): string {
  return count === 1 ? "1 ticket shipped" : `${String(count)} tickets shipped`;
}

/** Sprint bar contents: hunks committed toward the active ticket, or the shipped tally. */
export function buildSprintModel(sprint: SprintState): SprintModel {
  const required = Math.max(0, sprint.hunksRequiredForTicket);
  const committed = Math.min(Math.max(0, sprint.hunksCommittedInTicket), required);
  const heading = sprint.activeTicketId === null ? null : ticketHeading(sprint.activeTicketId);
  const shipped = shippedText(sprint.shippedTicketIds.length);
  if (sprint.activeTicketId === null || required === 0) {
    const ariaLabel = `Sprint: ${shipped}`;
    const empty = { segmentCount: 0, segmentsOn: 0, useMeter: false, progress: 0, countText: "" };
    return { ...empty, hasTicket: false, etaText: shipped, ariaLabel };
  }
  const useMeter = required > MAX_SPRINT_SEGMENTS;
  const countText = `${String(committed)}/${String(required)}`;
  const target = heading ?? "the active ticket";
  return {
    hasTicket: true,
    segmentCount: useMeter ? 0 : required,
    segmentsOn: useMeter ? 0 : committed,
    useMeter,
    progress: committed / required,
    countText,
    etaText: heading ?? shipped,
    ariaLabel: `Sprint progress: ${String(committed)} of ${String(required)} hunks for ${target}`,
  };
}

/** True when the active ticket has all its hunks committed but no PR has been opened for it. */
export function canOpenPullRequest(state: GameState): boolean {
  const { sprint } = state;
  if (sprint.activeTicketId === null || sprint.hunksRequiredForTicket <= 0) return false;
  if (sprint.hunksCommittedInTicket < sprint.hunksRequiredForTicket) return false;
  return !state.pipeline.pullRequests.some((pr) => pr.ticketId === sprint.activeTicketId);
}

function activeTokenCost(state: GameState): number {
  return getAct1Model(state.model.activeModelId)?.tokenCost ?? FALLBACK_TOKEN_COST;
}

/** True while the player cannot afford a single prompt with the active model. */
export function isRateLimited(state: GameState): boolean {
  return state.currencies.tokens < activeTokenCost(state);
}

/** Seconds until the next prompt is affordable, or null when not limited / never refilling. */
export function secondsUntilPrompt(state: GameState): number | null {
  const missing = activeTokenCost(state) - state.currencies.tokens;
  if (missing <= 0 || state.currencies.tokenRefillPerSec <= 0) return null;
  return missing / state.currencies.tokenRefillPerSec;
}

export interface QueueItemModel {
  readonly title: string;
  readonly meta: string;
  readonly stage: StageColumnId | null;
  readonly ariaLabel: string;
}

function diffStat(lines: readonly CodeLine[]): string {
  const added = lines.filter((line) => line.kind === "add").length;
  const removed = lines.filter((line) => line.kind === "remove").length;
  return removed > 0 ? `+${String(added)} −${String(removed)}` : `+${String(added)}`;
}

function prPhrase(pr: PullRequest | undefined): string {
  if (!pr) return "not in a PR yet";
  const column = STAGE_COLUMNS.find((def) => def.id === columnForStage(pr.stage));
  return `PR #${prNumber(pr.id)} in ${column?.ariaName ?? pr.stage}`;
}

/** Row copy for one queued commit: hash + diffstat over ticket + where its PR currently is. */
export function describeQueueItem(
  item: QueuedReviewItem,
  prs: readonly PullRequest[],
): QueueItemModel {
  const pr = item.prId === null ? undefined : prs.find((candidate) => candidate.id === item.prId);
  const ticket = ticketHeading(item.ticketId) ?? item.ticketId;
  const where = prPhrase(pr);
  return {
    title: `${item.commitHash} ${diffStat(item.lines)}`,
    meta: `${ticket} · ${where}`,
    stage: pr ? columnForStage(pr.stage) : null,
    ariaLabel: `Commit ${item.commitHash} for ${ticket}, ${where}`,
  };
}

/** "Resets in 0:04"-style countdown text for the limit row, or "" when not counting down. */
export function limitCountdownText(state: GameState): string {
  const remaining = secondsUntilPrompt(state);
  return remaining === null ? "" : formatShortDuration(remaining);
}
