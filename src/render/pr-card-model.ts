/**
 * Pure model of the PR Card (`.editor-top`), the stage object of the core loop: the active PR's
 * `PR #N` badge + full ticket title, one physical block per hunk (hollow slot → filled block → ✓
 * shine / crisp fixed block), `done/target`, and the projected `→ +N users · +$X/min` payout.
 * Reads `getActivePrStageSnapshot` only, so hidden bugs never leak. DOM-free (runs in Vitest).
 */
import type { ActivePrBlockState } from "../core/domain-types";
import type { ActivePrStageSnapshot } from "../core/selectors/stage-selectors";
import { compactCount, compactDollars } from "./objective-model";

/** Above this many hunks the tray switches from chunky squares to slim bars (still 1 per hunk). */
export const DENSE_BLOCK_THRESHOLD = 12;

export interface PrCardModel {
  /** False when no ticket is active (the card shows the calm "All tickets shipped" line). */
  readonly hasTicket: boolean;
  readonly badge: string;
  readonly title: string;
  readonly blocks: readonly ActivePrBlockState[];
  readonly isDense: boolean;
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

const NO_TICKET: PrCardModel = {
  hasTicket: false,
  badge: "",
  title: "All tickets shipped",
  blocks: [],
  isDense: false,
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
  return {
    hasTicket: true,
    badge,
    title: snapshot.title,
    blocks,
    isDense: blocks.length > DENSE_BLOCK_THRESHOLD,
    isReady,
    countText,
    usersText,
    rateText,
    ariaLabel: `${badge}: ${snapshot.title}. ${readiness} ${spokenBlocks(blocks)}. Ships for ${usersText}, ${rateText}.`,
  };
}
