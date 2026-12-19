/**
 * Pure Vibe Check ("Ship it blind") copy (spec §2.1): the conveyor CTA (`Vibe ×3` on phones,
 * `Ship it blind ×3 · 65 / 25 / 10%` wide), its three odds segments, the spoken label, and the reel
 * faces. Fix / Retry outranks Vibe: a bounced PR never shows the gamble. DOM-free.
 */
import type { VibeCheckView, VibeOfferView } from "../core/selectors/v6-selectors";
import type { VibeOutcome } from "../core/state";

export interface VibeSegment {
  readonly outcome: VibeOutcome;
  /** `65%` flex basis for the mini odds bar. */
  readonly widthPct: string;
}

export interface VibeCtaModel {
  readonly prId: string;
  readonly short: string;
  readonly long: string;
  readonly ariaLabel: string;
  readonly segments: readonly VibeSegment[];
}

export interface VibeFace {
  readonly outcome: VibeOutcome;
  readonly iconId: string;
  readonly word: string;
}

const FALLBACK_FACE: VibeFace = { outcome: "win", iconId: "check", word: "WORKS" };

/** Reel faces in cycle order (sprite icons, never raw emoji). */
export const VIBE_FACES: readonly VibeFace[] = [
  { outcome: "win", iconId: "check", word: "WORKS" },
  { outcome: "warn", iconId: "hand", word: "MY MACHINE" },
  { outcome: "fire", iconId: "flame", word: "INCIDENT" },
];

/** The face for an outcome (`win` as a fallback that never happens with a valid outcome). */
export function vibeFace(outcome: VibeOutcome): VibeFace {
  return VIBE_FACES.find((face) => face.outcome === outcome) ?? VIBE_FACES[0] ?? FALLBACK_FACE;
}

function multText(mult: number): string {
  return `×${Number.isInteger(mult) ? String(mult) : mult.toFixed(1)}`;
}

/** `×3` / `×1.5` / `×1` landing payout for a revealed outcome. */
export function vibePayoutText(multiplier: number): string {
  return multText(multiplier);
}

function ctaFor(offer: VibeOfferView): VibeCtaModel {
  const { winPct, warnPct, firePct } = offer.odds;
  const mult = multText(offer.payoutMult);
  const n = String(offer.prNumber);
  const ariaLabel =
    `Vibe check: ship PR ${n} blind for ${mult.slice(1)} times rewards. ` +
    `${String(winPct)} percent works, ${String(warnPct)} percent works on my machine, ` +
    `${String(firePct)} percent incident.`;
  return {
    prId: offer.prId,
    short: `Vibe ${mult}`,
    long: `Ship it blind ${mult} · ${String(winPct)} / ${String(warnPct)} / ${String(firePct)}%`,
    ariaLabel,
    segments: [
      { outcome: "win", widthPct: `${String(winPct)}%` },
      { outcome: "warn", widthPct: `${String(warnPct)}%` },
      { outcome: "fire", widthPct: `${String(firePct)}%` },
    ],
  };
}

/** The CTA while an offer stands, no roll is pending, and the conveyor has no Fix to show. */
export function buildVibeCta(view: VibeCheckView, hasFixCta: boolean): VibeCtaModel | null {
  if (!view.unlocked || hasFixCta || view.pending !== null || view.offer === null) return null;
  return ctaFor(view.offer);
}

/** `Rolling… 65 / 25 / 10%` (the reduced-motion stand-in for the reel). */
export function rollingText(view: VibeCheckView): string {
  const { winPct, warnPct, firePct } = view.odds;
  return `Rolling… ${String(winPct)} / ${String(warnPct)} / ${String(firePct)}%`;
}
