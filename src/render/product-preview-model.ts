/**
 * Pure model of the mini Product Preview beside the conveyor: a wireframe of the live product
 * (Bluefin in Acts 1-2, Sprout in Act 3) that grows one tile per shipped feature milestone. Each
 * feature id maps to one crisp sprite glyph by keyword, so new content needs no code. DOM-free.
 */
import type { ProductFeatureMilestone } from "../core/selectors/stage-selectors";

/** Most recent tiles drawn in the wireframe; the rest roll up into `+N`. */
export const MAX_PREVIEW_TILES = 6;

export interface PreviewTile {
  readonly featureId: string;
  readonly label: string;
  readonly iconId: string;
}

export interface ProductPreviewModel {
  readonly appName: string;
  readonly tiles: readonly PreviewTile[];
  readonly total: number;
  readonly hiddenCount: number;
  readonly ariaLabel: string;
}

/** First matching keyword wins; order runs from most specific to most generic. */
const FEATURE_GLYPHS: readonly (readonly [RegExp, string])[] = [
  [/dark_mode|light/, "moon"],
  [/spinner|loading/, "clock"],
  [/search|filter|scanner/, "eye"],
  [/chat|voice|letters|captions|prompt|summary|sparkle/, "comment"],
  [/sso|login|role|permission|secret|vault|protect/, "lock"],
  [/email|receipt|push|reminder|alert|pager/, "bell"],
  [/dashboard|graph|metric|sla|score|meter|adoption|live_users|sunlight/, "chart"],
  [/table|pagination|csv|export|audit_trail|notes|schedule|library/, "layers"],
  [/badge|passed|survived|postmortem|green|review/, "check"],
  [/swarm|batch|bulk|auto|flags|offline|engine|bot/, "zap"],
  [/button|approve|water|streak/, "hand"],
  [/plant|feed|landing|card|community|plus|the_pr/, "sparkle"],
];

/** Sprite glyph for a feature id (`file` when nothing matches). */
export function featureGlyph(featureId: string): string {
  for (const [pattern, iconId] of FEATURE_GLYPHS) {
    if (pattern.test(featureId)) return iconId;
  }
  return "file";
}

/** The live product's features: Act 3 is a fresh product (Sprout), Acts 1-2 share Bluefin. */
export function buildProductPreview(
  act: number,
  features: readonly ProductFeatureMilestone[],
): ProductPreviewModel {
  const isSprout = act >= 3;
  const mine = features.filter((feature) => (isSprout ? feature.act >= 3 : feature.act < 3));
  const tiles = mine.slice(-MAX_PREVIEW_TILES).map((feature) => ({
    featureId: feature.featureId,
    label: feature.label,
    iconId: featureGlyph(feature.featureId),
  }));
  const appName = isSprout ? "Sprout" : "Bluefin";
  const latest = mine.at(-1)?.label;
  const noun = mine.length === 1 ? "feature" : "features";
  return {
    appName,
    tiles,
    total: mine.length,
    hiddenCount: Math.max(0, mine.length - tiles.length),
    ariaLabel: latest
      ? `${appName} preview: ${String(mine.length)} ${noun} live, latest ${latest}`
      : `${appName} preview: nothing shipped yet`,
  };
}
