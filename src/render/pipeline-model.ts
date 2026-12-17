/**
 * Pure pipeline helpers shared by the PR strip, the Clicker Dock and the review queue (no DOM): the
 * stage columns (for queue-row tints and aria names), the PR display number (the ticket's `#N`, so
 * `#3 Add a spinner` ships as `PR #3`), m:ss countdowns and the one PR waiting for a manual tap.
 */
import type { PipelineStage, PullRequest } from "../core/domain-types";
import { findTicket } from "./hunk-meta";

/** Visual columns of the pipeline; core's `deploy` stage is shown as Prod. */
export type StageColumnId = "ci" | "review" | "merge" | "prod";

export interface StageColumnDef {
  readonly id: StageColumnId;
  readonly label: string;
  readonly iconId: string;
  readonly ariaName: string;
}

export const STAGE_COLUMNS: readonly StageColumnDef[] = [
  { id: "ci", label: "CI", iconId: "ci", ariaName: "CI" },
  { id: "review", label: "Review", iconId: "eye", ariaName: "review" },
  { id: "merge", label: "Merge", iconId: "merge", ariaName: "merge" },
  { id: "prod", label: "Prod", iconId: "rocket", ariaName: "prod" },
];

const COLUMN_FOR_STAGE: Readonly<Record<PipelineStage, StageColumnId>> = {
  ci: "ci",
  review: "review",
  merge: "merge",
  deploy: "prod",
};

const STAGE_ORDER: Readonly<Record<PipelineStage, number>> = {
  ci: 0,
  review: 1,
  merge: 2,
  deploy: 3,
};

const SECONDS_PER_MINUTE = 60;
const SECONDS_PAD = 2;

/** Maps a core pipeline stage to its column. */
export function columnForStage(stage: PipelineStage): StageColumnId {
  return COLUMN_FOR_STAGE[stage];
}

/**
 * Display number of a PR: its ticket's number (`#3 Add a spinner` → `3`), so the ticket bar, the
 * dock and the PR strip all name the same thing; falls back to the id's digits ("pr-44" → "44").
 */
export function prNumber(prId: string, ticketId?: string): string {
  const ticket = ticketId === undefined ? undefined : findTicket(ticketId);
  if (ticket) return String(ticket.number);
  return /(\d+)$/.exec(prId)?.[1] ?? prId;
}

/** `prNumber` for a pull request. */
export function prNumberOf(pr: Pick<PullRequest, "id" | "ticketId">): string {
  return prNumber(pr.id, pr.ticketId);
}

/** Compact m:ss for remaining seconds (rounded up so "0:00" only shows when done). */
export function formatShortDuration(totalSec: number): string {
  const whole = Math.max(0, Math.ceil(totalSec));
  const minutes = Math.floor(whole / SECONDS_PER_MINUTE);
  const rest = String(whole % SECONDS_PER_MINUTE).padStart(SECONDS_PAD, "0");
  return `${String(minutes)}:${rest}`;
}

/** The one PR that gets the accent: the furthest-along PR waiting for a manual tap. */
export function pickActionPrId(prs: readonly PullRequest[]): string | null {
  let best: PullRequest | null = null;
  for (const pr of prs) {
    if (pr.status !== "waiting_manual") continue;
    if (best === null || STAGE_ORDER[pr.stage] > STAGE_ORDER[best.stage]) best = pr;
  }
  return best?.id ?? null;
}
