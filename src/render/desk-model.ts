/**
 * Pure desk presentation rules (no DOM): how much of the Claims Portal preview is built after
 * K shipped tickets, and the quantised coffee level that mirrors the Flow meter.
 */

const MAX_NAV_ITEMS = 3;
const MAX_ROWS = 4;
/** The blue button ships first (ticket #1), so the CTA appears with the first ship. */
const CTA_AFTER_SHIPS = 1;
/** Nav items start appearing once the portal has a couple of features. */
const NAV_AFTER_SHIPS = 2;
const SHIPS_PER_ROW = 2;
/** Coffee level steps: enough to read as continuous without writing every tick. */
export const COFFEE_STEPS = 20;

export interface PreviewFeatures {
  readonly shippedCount: number;
  readonly version: string;
  readonly navItems: number;
  readonly rows: number;
  readonly hasCta: boolean;
  readonly ariaLabel: string;
}

/** Product preview contents after `shippedCount` tickets have shipped. */
export function previewFeatures(shippedCount: number): PreviewFeatures {
  const count = Math.max(0, Math.floor(shippedCount));
  const version = `v0.${String(count)}`;
  const features = count === 1 ? "1 feature shipped" : `${String(count)} features shipped`;
  return {
    shippedCount: count,
    version,
    navItems: Math.min(MAX_NAV_ITEMS, Math.max(0, count - NAV_AFTER_SHIPS + 1)),
    rows: Math.min(MAX_ROWS, 1 + Math.floor(count / SHIPS_PER_ROW)),
    hasCta: count >= CTA_AFTER_SHIPS,
    ariaLabel: `Product preview: Claims Portal ${version}, ${features}`,
  };
}

/** Clamps a 0..1 level and snaps it to `steps` increments (fewer, cheaper style writes). */
export function quantizeLevel(level: number, steps: number = COFFEE_STEPS): number {
  if (!Number.isFinite(level) || steps <= 0) return 0;
  const clamped = Math.min(1, Math.max(0, level));
  return Math.round(clamped * steps) / steps;
}
