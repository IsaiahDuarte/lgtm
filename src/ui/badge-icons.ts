/**
 * Custom SVG medallion metadata & DOM factory for all 30 V1 achievements (5 category shelves).
 * Uses sprite glyphs from `icons.svg` (1.75px stroke) tinted via semantic category CSS tokens.
 */
import type { V1AchievementId } from "../core/content/act23/achievements";
import type { AchievementCategory } from "../core/content/act23/schemas-act23";
import { el, icon } from "./dom";

export interface BadgeVisualMeta {
  readonly iconId: string;
  readonly tip: string;
}

export interface CategoryShelfMeta {
  readonly category: AchievementCategory;
  readonly label: string;
  readonly iconId: string;
}

/** Ordered category shelves displayed in the Career Modal Badges tab. */
export const BADGE_SHELVES: readonly CategoryShelfMeta[] = [
  { category: "shipping", label: "Shipping", iconId: "rocket" },
  { category: "review", label: "Code Review", iconId: "eye" },
  { category: "chaos", label: "Production Chaos", iconId: "flame" },
  { category: "career", label: "Career & Scale", iconId: "trophy" },
  { category: "story", label: "Story & Endings", iconId: "quill" },
];

const CATEGORY_MAP: Readonly<Record<AchievementCategory, CategoryShelfMeta>> = {
  shipping: { category: "shipping", label: "Shipping", iconId: "rocket" },
  review: { category: "review", label: "Code Review", iconId: "eye" },
  chaos: { category: "chaos", label: "Production Chaos", iconId: "flame" },
  career: { category: "career", label: "Career & Scale", iconId: "trophy" },
  story: { category: "story", label: "Story & Endings", iconId: "quill" },
};

/** Per-badge sprite icon and concrete unlock tip for all 30 V1 achievements. */
export const BADGE_META: Readonly<Record<V1AchievementId, BadgeVisualMeta>> = {
  button_is_blue: {
    iconId: "rocket",
    tip: "Prompt changes, commit them, and merge your first PR at Bluefin.",
  },
  works_on_my_machine: {
    iconId: "bug",
    tip: "Ship a PR containing an unreviewed bug straight to production.",
  },
  read_the_diff: {
    iconId: "eye",
    tip: "Press R to Review: each tap checks the next line and fixes bugs.",
  },
  eagle_eye_streak: {
    iconId: "sparkle",
    tip: "Catch 10 bugs in a row by reviewing, without missing one.",
  },
  zero_bug_sprint: {
    iconId: "shield",
    tip: "Ship 5 tickets back-to-back with zero bugs escaping to prod.",
  },
  first_postmortem: {
    iconId: "bell",
    tip: "Triage and resolve your first production incident to earn Lessons.",
  },
  s_tier_firefighter: {
    iconId: "zap",
    tip: "Match all 3 root-cause log lines and resolve an incident in S-tier MTTR.",
  },
  lgtm_enthusiast: {
    iconId: "check",
    tip: "Accept 250 hunks with LGTM across your run.",
  },
  no_notes: {
    iconId: "arrow-right",
    tip: "Click LGTM on 50 consecutive hunks without running a review.",
  },
  flow_junkie: {
    iconId: "mug",
    tip: "Fill the Coffee Flow mug and activate Flow State 20 times.",
  },
  golden_vibes: {
    iconId: "star",
    tip: "Claim 15 Golden Prompts when they drift across the notification bar.",
  },
  keyboard_cat: {
    iconId: "cat",
    tip: "Keep coding long enough and a furry coworker may walk across your keys.",
  },
  while_you_slept: {
    iconId: "comment",
    tip: "Return after stepping away and claim your Squawk offline catch-up.",
  },
  friday_deployer: {
    iconId: "flame",
    tip: "Unlock Friday Deploys in Act 2 Tools, switch it on, and ship a ticket.",
  },
  yolo_believer: {
    iconId: "terminal",
    tip: "Unlock YOLO Mode in Act 2 Tools and let it auto-accept 500 hunks.",
  },
  rm_rf_survivor: {
    iconId: "rollback",
    tip: "Leave YOLO Mode running until an agent gets a little too eager to clean up.",
  },
  key_rotator: {
    iconId: "key",
    tip: "Catch and rotate a leaked secret key during Act 2 security pressure.",
  },
  incident_veteran: {
    iconId: "alert",
    tip: "Survive 25 production incidents across your engineering career.",
  },
  clean_sweep: {
    iconId: "book",
    tip: "Spend Lessons from postmortems to unlock every Engineering Practice.",
  },
  first_job_hop: {
    iconId: "brief",
    tip: "Complete Act 2 and accept Priya's offer to join Sprout in Act 3.",
  },
  vibe_certified: {
    iconId: "medal",
    tip: "Accept 2,500 hunks via LGTM across your career.",
  },
  conflict_resolver: {
    iconId: "git-merge",
    tip: "Pick the clean side on 15 Teraflop Megacluster merge conflicts in Act 3.",
  },
  model_collector: {
    iconId: "quill",
    tip: "Unlock all 5 Teraflop tiers from Tab-complete to Teraflop Megacluster.",
  },
  swarm_commander: {
    iconId: "layers",
    tip: "Upgrade Teraflop Megacluster lanes and run all 8 parallel lanes at once.",
  },
  boss_slayer: {
    iconId: "trophy",
    tip: "Defeat all 6 Act boss events from Quarter-end Demo through The PR.",
  },
  ten_thousand_users: {
    iconId: "users",
    tip: "Scale Sprout's servers and ship features past 50,000 active users.",
  },
  unicorn_arr: {
    iconId: "dollar",
    tip: "Grow lifetime ARR across your career past $1,000,000.",
  },
  ten_thousand_files: {
    iconId: "file",
    tip: "Reach Sprout's Act 3 climax and trigger The PR boss event.",
  },
  chaos_ending: {
    iconId: "flame",
    tip: "At The PR finale, choose LGTM and ship all 10,482 files unread.",
  },
  true_ending: {
    iconId: "crown",
    tip: "At The PR finale, choose Review it and clear the Eagle-Eye gauntlet.",
  },
};

const FALLBACK_META: BadgeVisualMeta = {
  iconId: "medal",
  tip: "Keep shipping, reviewing, and surviving production to unlock this badge.",
};

const BADGE_META_MAP: ReadonlyMap<string, BadgeVisualMeta> = new Map(Object.entries(BADGE_META));

/** Returns badge icon and unlock tip for an achievement ID. */
export function getBadgeMeta(id: string): BadgeVisualMeta {
  return BADGE_META_MAP.get(id) ?? FALLBACK_META;
}

/** Returns category shelf display metadata. */
export function getCategoryMeta(category: AchievementCategory): CategoryShelfMeta {
  return CATEGORY_MAP[category];
}

export type MedallionState = "unlocked" | "locked" | "secret";

export type MedallionSize = "xs" | "sm" | "md" | "lg";

/** Renders a category-tinted SVG medallion frame (40px xs / 48px sm / 64px md / 72px lg). */
export function createMedallion(
  iconId: string,
  category: AchievementCategory,
  state: MedallionState,
  size: MedallionSize = "sm",
): HTMLSpanElement {
  const frame = el("span", `medallion medallion-${size}`);
  frame.dataset["cat"] = category;
  frame.dataset["state"] = state;
  frame.setAttribute("aria-hidden", "true");
  const glyph = state === "secret" ? "question" : iconId;
  frame.append(icon(glyph, "medallion-ico"));
  return frame;
}
