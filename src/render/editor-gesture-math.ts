/** Pure gesture math for the active hunk (swipe-to-LGTM, tap-to-review, hold-to-skim). */

/** Movement (px) under which a press still counts as "not moved" (tap / hold). */
export const GESTURE_SLOP_PX = 8;
/** Longest press (ms) that still counts as a tap. */
export const TAP_MAX_MS = 300;
/** Press duration (ms) that triggers hold-to-skim (spec-v1.md §2: "takes ~1 s"). */
export const HOLD_TO_SKIM_MS = 1000;
/** Delay (ms) before the hold progress hairline appears, so quick taps never show it. */
export const HOLD_FEEDBACK_DELAY_MS = 150;
/** Browser default root font size, used when the computed size cannot be read. */
export const DEFAULT_ROOT_FONT_PX = 16;
/** Fallback for `--swipe-commit-distance` (6rem at the default root font size). */
export const DEFAULT_SWIPE_COMMIT_PX = 6 * DEFAULT_ROOT_FONT_PX;

/** `--swipe` is written with 3 decimals so guarded writes skip sub-pixel noise. */
const SWIPE_PRECISION = 1000;
const LENGTH_PATTERN = /^\s*(-?\d*\.?\d+)\s*(px|rem|em)?\s*$/;

/** Parses a CSS length token (`6rem`, `96px`, `6em`) into px against the root font size. */
export function parseCssLengthPx(value: string, rootFontPx: number, fallbackPx: number): number {
  const match = LENGTH_PATTERN.exec(value);
  if (!match) return fallbackPx;
  const amount = Number(match[1]);
  const px = match[2] === "rem" || match[2] === "em" ? amount * rootFontPx : amount;
  return Number.isFinite(px) && px > 0 ? px : fallbackPx;
}

/** Swipe fill 0..1 for a horizontal drag distance (left drags never fill). */
export function swipeRatio(dx: number, commitDistancePx: number): number {
  if (commitDistancePx <= 0) return 0;
  return Math.max(0, Math.min(1, dx / commitDistancePx));
}

/** True once a pointer moved past the slop in any direction. */
export function isPastSlop(dx: number, dy: number): boolean {
  return Math.abs(dx) > GESTURE_SLOP_PX || Math.abs(dy) > GESTURE_SLOP_PX;
}

/** True when a moved pointer reads as a rightward horizontal swipe (vs a vertical scroll). */
export function isRightwardSwipe(dx: number, dy: number): boolean {
  return dx > GESTURE_SLOP_PX && Math.abs(dx) > Math.abs(dy);
}

/** True when an unmoved press released quickly enough to be a tap. */
export function isTap(elapsedMs: number): boolean {
  return elapsedMs >= 0 && elapsedMs < TAP_MAX_MS;
}

/** Formats a swipe ratio for the `--swipe` custom property. */
export function formatSwipe(ratio: number): string {
  return String(Math.round(ratio * SWIPE_PRECISION) / SWIPE_PRECISION);
}
