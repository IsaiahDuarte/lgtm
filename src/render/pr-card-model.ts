/**
 * Pure model of the PR Card (`.editor-top`), the stage object of the core loop: the active PR's
 * `PR #N` badge + full ticket title, one physical block per hunk (hollow slot → filled block → ✓
 * shine / crisp fixed block), `done/target`, and the projected `→ +N users · +$X/min` payout.
 * Reads `getActivePrStageSnapshot` only, so hidden bugs never leak. DOM-free (runs in Vitest).
 */
import type { ActivePrBlockState } from "../core/domain-types";
import type { ActivePrStageSnapshot } from "../core/selectors/stage-selectors";
import { compactCount, compactDollars } from "./objective-model";

/** Above this many hunks the tray switches from chunky squares to slim bars. */
export const DENSE_BLOCK_THRESHOLD = 12;
/** Above this many hunks the tray becomes a continuous stacked progress bar (no 1px barcode). */
export const BAR_BLOCK_THRESHOLD = 16;

export interface PrBarSegments {
  readonly reviewedPct: string;
  readonly caughtPct: string;
  readonly acceptedPct: string;
}

export interface PrCardModel {
  /** False when no ticket is active (the card shows the calm "All tickets shipped" line). */
  readonly hasTicket: boolean;
  readonly badge: string;
  readonly title: string;
  readonly blocks: readonly ActivePrBlockState[];
  readonly isDense: boolean;
  readonly isBar: boolean;
  readonly bar: PrBarSegments;
  readonly isReady: boolean;
  readonly countText: string;
  readonly usersText: string;
  readonly rateText: string;
  readonly ariaLabel: string;
}

const BLOCK_SPOKEN: Readonly<Record<ActivePrBlockState, string>> = {
  pending: "to write",
  accepted_unreviewed: "accepted",
  reviewed_clean: "reviewed clean",
  bug_caught: "bug caught and fixed",
};

function spokenBlocks(blocks: readonly ActivePrBlockState[]): string {
  const counts = new Map<ActivePrBlockState, number>();
  for (const block of blocks) counts.set(block, (counts.get(block) ?? 0) + 1);
  const parts: string[] = [];
  for (const [state, count] of counts) parts.push(`${String(count)} ${BLOCK_SPOKEN[state]}`);
  return parts.join(", ");
}

/** `+500 users` / `+1 user` */
export function usersPreviewText(count: number): string {
  const rounded = Math.max(0, Math.round(count));
  return `+${compactCount(rounded)} ${rounded === 1 ? "user" : "users"}`;
}

/** `+$750/min` from the snapshot's ARR-derived `$/min` payout preview. */
export function ratePreviewText(dollarsPerMin: number): string {
  return `+${compactDollars(Math.round(dollarsPerMin))}/min`;
}

const EMPTY_BAR: PrBarSegments = { reviewedPct: "0%", caughtPct: "0%", acceptedPct: "0%" };

function pct(count: number, total: number): string {
  if (count <= 0 || total <= 0) return "0%";
  return `${((count / total) * 100).toFixed(2)}%`;
}

function buildBarSegments(blocks: readonly ActivePrBlockState[]): PrBarSegments {
  let reviewed = 0;
  let caught = 0;
  let accepted = 0;
  for (const state of blocks) {
    if (state === "reviewed_clean") reviewed += 1;
    else if (state === "bug_caught") caught += 1;
    else if (state === "accepted_unreviewed") accepted += 1;
  }
  return {
    reviewedPct: pct(reviewed, blocks.length),
    caughtPct: pct(caught, blocks.length),
    acceptedPct: pct(accepted, blocks.length),
  };
}

const NO_TICKET: PrCardModel = {
  hasTicket: false,
  badge: "",
  title: "All tickets shipped",
  blocks: [],
  isDense: false,
  isBar: false,
  bar: EMPTY_BAR,
  isReady: false,
  countText: "",
  usersText: "",
  rateText: "",
  ariaLabel: "All tickets shipped",
};

/** PR Card contents for the current stage snapshot. */
export function buildPrCard(snapshot: ActivePrStageSnapshot): PrCardModel {
  if (snapshot.ticketNumber === null || snapshot.hunksTarget <= 0) return NO_TICKET;
  const blocks = snapshot.blocks.map((block) => block.state);
  const done = Math.min(snapshot.hunksCompleted, snapshot.hunksTarget);
  const badge = `PR #${String(snapshot.ticketNumber)}`;
  const countText = `${String(done)}/${String(snapshot.hunksTarget)}`;
  const usersText = usersPreviewText(snapshot.usersPreview);
  const rateText = ratePreviewText(snapshot.payoutPreview);
  const isReady = done >= snapshot.hunksTarget;
  const readiness = isReady ? "Ready to open." : `${countText} changes.`;
  const isBar = blocks.length > BAR_BLOCK_THRESHOLD;
  return {
    hasTicket: true,
    badge,
    title: snapshot.title,
    blocks,
    isDense: !isBar && blocks.length > DENSE_BLOCK_THRESHOLD,
    isBar,
    bar: isBar ? buildBarSegments(blocks) : EMPTY_BAR,
    isReady,
    countText,
    usersText,
    rateText,
    ariaLabel: `${badge}: ${snapshot.title}. ${readiness} ${spokenBlocks(blocks)}. Ships for ${usersText}, ${rateText}.`,
  };
}
