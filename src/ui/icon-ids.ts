/**
 * Typed ids for every `<symbol id="i-…">` in icons.svg (without the `i-` prefix), grouped by family.
 * icon-sprite.test.ts keeps this list and the sprite in lockstep, so a typo is a type error, not a blank box.
 *
 * One icon = one meaning: `trophy`, `star` and `medal` mean *achievements* and nothing else. Events use the
 * takeover glyphs, opportunities use `golden-prompt` / `next-buy`, and "new" uses `new-mechanic`.
 */

/** Original v1/v2 glyphs (chrome, currencies, pipeline, badges). */
const CORE_ICON_IDS = [
  "squawk",
  "settings",
  "sun",
  "moon",
  "check",
  "x",
  "bug",
  "eye",
  "flame",
  "mug",
  "ci",
  "merge",
  "rocket",
  "bolt",
  "token",
  "book",
  "brief",
  "hash",
  "at",
  "up",
  "chev",
  "hand",
  "alert",
  "file",
  "quill",
  "lock",
  "comment",
  "prompt",
  "bell",
  "star",
  "queue",
  "wrench",
  "rollback",
  "dot",
  "commit",
  "arrow-right",
  "chev-down",
  "sparkle",
  "trophy",
  "help",
  "question",
  "medal",
  "shield",
  "crown",
  "terminal",
  "users",
  "zap",
  "git-merge",
  "podium",
  "chart",
  "flag",
  "back",
  "clock",
  "key",
  "cat",
  "layers",
  "dollar",
  "sq-logo",
  "career",
] as const;

/** v3 event takeovers and single-meaning opportunity glyphs. */
const EVENT_ICON_IDS = [
  "incident-siren",
  "boss-shield",
  "boss-audit",
  "merge-conflict",
  "job-hop-offer",
  "finale-rocket",
  "conveyor-ship",
  "pr-card",
  "golden-prompt",
  "next-buy",
  "new-mechanic",
] as const;

/** v3 upgrade glyphs (see upgrade-icons.ts for the effect mapping). */
const UPGRADE_ICON_IDS = [
  "upg-tools",
  "upg-skills",
  "upg-practice",
  "upg-context",
  "upg-tokens",
  "upg-refill",
  "upg-efficiency",
  "upg-speed",
  "upg-servers",
  "upg-cloud",
  "upg-auto",
  "upg-ci",
  "upg-merge",
  "upg-deploy",
  "upg-queue",
  "upg-model",
  "upg-dnd",
  "upg-flow",
  "upg-flow-auto",
  "upg-focus",
  "upg-review",
  "upg-skim",
  "upg-eagle",
  "upg-sense",
  "upg-spec",
  "upg-tests",
  "upg-retry",
  "upg-tdd",
  "upg-lint",
  "upg-types",
  "upg-secret",
  "upg-coverage",
  "upg-postmortem",
  "upg-staging",
  "upg-flags",
  "upg-canary",
  "upg-oncall",
  "upg-yolo",
  "upg-friday",
  "upg-mttr",
  "upg-pager",
  "upg-runbook",
  "upg-rollback",
  "upg-pricing",
  "upg-growth",
  "upg-shield",
  "upg-perf",
  "upg-bot",
  "upg-team",
  "upg-swarm",
  "upg-scan",
] as const;

/** Full-colour Squawk emoji glyphs (hardcoded fills, not currentColor) that replace raw emoji. */
const REACTION_ICON_IDS = [
  "r-skull",
  "r-fire",
  "r-eyes",
  "r-party",
  "r-sparkles",
  "r-sprout",
  "r-pray",
  "r-clap",
  "r-chart",
  "r-brain",
  "r-shock",
  "r-laugh",
  "r-smile",
  "r-cry",
  "r-heart",
  "r-heartbreak",
  "r-wave",
  "r-point",
  "r-100",
  "r-bot",
  "r-paw",
  "r-note",
  "r-win",
  "r-rock",
  "r-popcorn",
  "r-swords",
  "r-thumbs",
  "r-ok",
  "r-megaphone",
  "r-inbox",
  "r-headphones",
  "r-emote",
  "r-rocket",
  "r-coffee",
  "r-zap",
  "r-bug",
  "r-warn",
  "r-red",
  "r-siren",
  "r-key",
  "r-moon",
  "r-bell",
  "r-hourglass",
  "r-yellow",
  "r-laptop",
  "r-cat",
] as const;

/** Brand marks (full-colour, last in the sprite). */
const BRAND_ICON_IDS = ["lgtm-mark"] as const;

/** Every sprite symbol id, in sprite order. */
export const SPRITE_ICON_IDS = [
  ...CORE_ICON_IDS,
  ...EVENT_ICON_IDS,
  ...UPGRADE_ICON_IDS,
  ...REACTION_ICON_IDS,
  ...BRAND_ICON_IDS,
] as const;

/** A sprite symbol id: pass to `icon(id)` from dom.ts, which renders `<use href="#i-{id}">`. */
export type SpriteIconId = (typeof SPRITE_ICON_IDS)[number];

/** Glyphs reserved for achievements (trophies, badges, the Career screen). Never reuse them elsewhere. */
export const ACHIEVEMENT_ICON_IDS = [
  "trophy",
  "star",
  "medal",
] as const satisfies readonly SpriteIconId[];

const ICON_ID_SET: ReadonlySet<string> = new Set<string>(SPRITE_ICON_IDS);

/** Narrows an arbitrary string (content data, saved state) to a sprite id. */
export function isSpriteIconId(id: string): id is SpriteIconId {
  return ICON_ID_SET.has(id);
}

/** Event takeovers that own a colour band (tokens.css `--band-*`, base.css `.band-*`). */
export type TakeoverKind = "incident" | "boss" | "conflict" | "finale";

export interface TakeoverVisual {
  readonly iconId: SpriteIconId;
  readonly bandClass: `band-${TakeoverKind}`;
  readonly label: string;
}

/** Icon + band per takeover. The Audit boss swaps in `boss-audit`; a job hop uses `job-hop-offer` unbanded. */
export const TAKEOVER_VISUALS: Readonly<Record<TakeoverKind, TakeoverVisual>> = {
  incident: { iconId: "incident-siren", bandClass: "band-incident", label: "Incident" },
  boss: { iconId: "boss-shield", bandClass: "band-boss", label: "Boss" },
  conflict: { iconId: "merge-conflict", bandClass: "band-conflict", label: "Merge conflict" },
  finale: { iconId: "finale-rocket", bandClass: "band-finale", label: "The PR" },
};
