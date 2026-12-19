/**
 * Canvas paint helpers for the FX overlay: the token palette (indexes are shared with `fx-burst.ts`
 * and `fx-tiers.ts`) and the single confetti/spark quad draw.
 */
import { lifeFraction } from "./particle-pool";
import type { ParticlePool } from "./particle-pool";

/** Palette order matters: particle `color` fields are indexes into this list. */
export const PALETTE_TOKENS = [
  "--accent",
  "--ok",
  "--sense",
  "--info",
  "--cur-xp",
  "--fg-strong",
  "--gold",
  "--approve",
] as const;

/** Resolves the palette tokens to colours (falls back to `currentColor` when unstyled). */
export function readPalette(): readonly string[] {
  const styles = getComputedStyle(document.documentElement);
  const colors = PALETTE_TOKENS.map((token) => styles.getPropertyValue(token).trim()).filter(
    (value) => value !== "",
  );
  return colors.length > 0 ? colors : ["currentColor"];
}

/** Draws one particle as a rotated quad that fades over its last stretch of life. */
export function drawParticle(
  context: CanvasRenderingContext2D,
  pool: ParticlePool,
  index: number,
  color: string,
): void {
  const remaining = Math.max(0, Math.min(1, lifeFraction(pool, index)));
  const alpha = Math.min(1, remaining * 1.35);
  const x = pool.x[index] ?? 0;
  const y = pool.y[index] ?? 0;
  const size = pool.size[index] ?? 0;
  context.save();
  context.globalAlpha = alpha;
  context.translate(x, y);
  context.rotate(pool.rotation[index] ?? 0);
  context.fillStyle = color;
  context.fillRect(-size, -size * 0.45, size * 2, size * 0.9);
  context.restore();
}
