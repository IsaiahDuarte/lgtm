/**
 * Pure "Bigger Hunks" readout for the PR card (spec §1.4): Context Boost made visible as a quiet
 * `.pr-credit` chip (`3× big` on phones, `196 → 62 big hunks` on a wide card) plus an optional
 * `tok/s` badge when the stage snapshot carries a prompt throughput. Null below ×1.05 credit.
 */
import type { ActivePrStageSnapshot } from "../core/selectors/stage-selectors";
import { compactCount } from "./objective-model";

/** Below this credit per hunk the chip stays hidden (Act 1 second 0 shows nothing new). */
export const MIN_VISIBLE_CREDIT = 1.05;

export interface PrCreditModel {
  readonly short: string;
  readonly long: string;
  readonly spoken: string;
  /** `12 tok/s` when the snapshot reports prompt throughput; null otherwise. */
  readonly rate: string | null;
}

function creditText(credit: number): string {
  return Number.isInteger(credit) ? String(credit) : credit.toFixed(1);
}

/** Optional prompt throughput (`tokensPerSec`) some stage snapshots carry. */
export function tokensPerSecOf(snapshot: ActivePrStageSnapshot): number | null {
  if (!("tokensPerSec" in snapshot)) return null;
  const value = snapshot.tokensPerSec;
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

/** The credit chip for the active ticket, or null when Context Boost isn't compressing anything. */
export function buildPrCredit(snapshot: ActivePrStageSnapshot): PrCreditModel | null {
  const credit = snapshot.creditPerHunk ?? snapshot.hunkCredit ?? 1;
  if (snapshot.ticketNumber === null || credit < MIN_VISIBLE_CREDIT) return null;
  const target = snapshot.hunksTarget;
  const raw = snapshot.hunksTargetRaw ?? target;
  const times = creditText(credit);
  const isCompressed = raw > target;
  const long = isCompressed
    ? `${compactCount(raw)} → ${compactCount(target)} big hunks`
    : `${times}× credit per hunk`;
  const spoken = isCompressed
    ? `Context Boost: ${compactCount(raw)} changes compressed to ${compactCount(target)} big hunks`
    : `Context Boost: each hunk counts ${times} times`;
  const perSec = tokensPerSecOf(snapshot);
  const rate = perSec === null ? null : `${compactCount(Math.round(perSec))} tok/s`;
  return { short: `${times}× big`, long, spoken, rate };
}
