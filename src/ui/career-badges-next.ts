/**
 * Pure selectors for the Career Badges hero/spotlight/next-up sections (split out of
 * `career-model.ts` which is at its 300-line ceiling).
 */
import type { BadgesOverview, BadgeTileModel } from "./career-model";

export interface BadgeSpotlight {
  readonly primary: BadgeTileModel;
  readonly extraCount: number;
}

/**
 * Selects up to `limit` locked, visible, non-secret badges that have live progress (`ratio > 0`),
 * ordered closest-to-unlock first (ratio desc, then smallest target asc).
 */
export function selectNextUp(overview: BadgesOverview, limit = 3): readonly BadgeTileModel[] {
  if (limit <= 0) return [];
  const candidates = overview.shelves
    .flatMap((shelf) => shelf.badges)
    .filter(
      (tile) => !tile.unlocked && !tile.isMasked && !tile.isSecret && tile.progress.ratio > 0,
    );
  candidates.sort((a, b) => {
    if (b.progress.ratio !== a.progress.ratio) return b.progress.ratio - a.progress.ratio;
    return a.progress.target - b.progress.target;
  });
  return candidates.slice(0, limit);
}

/** Picks the first newly-unlocked badge for the "Just unlocked" spotlight, plus any extra count. */
export function selectSpotlight(overview: BadgesOverview): BadgeSpotlight | null {
  const fresh = overview.shelves
    .flatMap((shelf) => shelf.badges)
    .filter((tile) => tile.unlocked && tile.isNew);
  const primary = fresh[0];
  if (!primary) return null;
  return { primary, extraCount: fresh.length - 1 };
}
