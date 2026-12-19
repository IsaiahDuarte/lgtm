/**
 * Upgrade row glyphs: every upgrade effect kind maps to one compact `upg-*` sprite icon so a row scans as
 * icon · name · effect · price in ~200ms (the Rico's Haul pattern). The Record is exhaustive over
 * `V1UpgradeEffectKind`, so adding an effect kind in core is a type error here until it gets an icon.
 */
import type { V1UpgradeEffectKind } from "../core/content/catalog";
import type { ToggleFeatureKey, UpgradeCategory } from "../core/domain-types";
import type { SpriteIconId } from "./icon-ids";

/** One glyph per effect. Kinds that share an icon share a meaning (bigger diffs, Do-Not-Disturb). */
export const UPGRADE_EFFECT_ICONS: Readonly<Record<V1UpgradeEffectKind, SpriteIconId>> = {
  unlock_model: "upg-model",
  lines_per_hunk: "upg-context",
  hunks_per_prompt: "upg-context",
  token_cap: "upg-tokens",
  token_refill_pct: "upg-refill",
  token_cost_reduction: "upg-efficiency",
  stream_speed_pct: "upg-speed",
  bug_rate_reduction: "upg-spec",
  review_speed_pct: "upg-review",
  skim_accuracy: "upg-skim",
  eagle_eye_xp_mult: "upg-eagle",
  bug_sense: "upg-sense",
  ci_coverage: "upg-tests",
  ci_flaky_retry: "upg-retry",
  ci_catches_stubs: "upg-tdd",
  server_capacity: "upg-servers",
  auto_commit: "upg-auto",
  prompt_latch: "lock",
  pair_agent_lite: "upg-scan",
  enable_ci: "upg-ci",
  auto_merge: "upg-merge",
  auto_deploy: "upg-deploy",
  practice_linter: "upg-lint",
  practice_typecheck: "upg-types",
  practice_secret_scanner: "upg-secret",
  practice_coverage_gate: "upg-coverage",
  postmortem_lessons_mult: "upg-postmortem",
  flow_fill_pct: "upg-flow",
  flow_duration_sec: "upg-focus",
  dnd_banner_cooldown: "upg-dnd",
  merge_queue_slots: "upg-queue",
  unlock_toggle: "upg-yolo",
  cloud_autoscale_pct: "upg-cloud",
  flow_auto_trigger: "upg-flow-auto",
  incident_mttr_pct: "upg-mttr",
  page_warning_sec: "upg-pager",
  auto_rollback: "upg-rollback",
  runbook_triage_assist: "upg-runbook",
  swarm_lanes: "upg-swarm",
  review_bot_catch_pct: "upg-bot",
  mentor_theo_xp_rate: "upg-team",
  senior_perf_review: "upg-perf",
  arr_per_user_pct: "upg-pricing",
  growth_per_feature_pct: "upg-growth",
  churn_resistance_pct: "upg-shield",
  practice_staging_env: "upg-staging",
  practice_feature_flags: "upg-flags",
  practice_canary_deploys: "upg-canary",
  practice_oncall_bot: "upg-oncall",
  auto_scan_chance: "upg-scan",
  extra_org_seat: "users",
  fine_tune_reviewer_pct: "eye",
  squad_unlock: "upg-team",
};

/** `unlock_toggle` upgrades are told apart by the toggle they unlock. */
export const TOGGLE_UNLOCK_ICONS: Readonly<Record<ToggleFeatureKey, SpriteIconId>> = {
  yoloMode: "upg-yolo",
  fridayDeploys: "upg-friday",
};

/** Per-id exceptions where the player-facing item differs from its effect (Focus Filter mutes bots). */
const UPGRADE_ID_ICONS: ReadonlyMap<string, SpriteIconId> = new Map<string, SpriteIconId>([
  ["dnd_mode", "upg-dnd"],
]);

/** Tab / shelf glyph per upgrade category (currency glyphs stay on prices). */
export const UPGRADE_CATEGORY_ICONS: Readonly<Record<UpgradeCategory, SpriteIconId>> = {
  tools: "upg-tools",
  skills: "upg-skills",
  practices: "upg-practice",
};

/** Glyph for the future F3-A Auto-scan upgrade (AI Review folded into an upgrade). */
export const AUTO_SCAN_ICON: SpriteIconId = "upg-scan";

/** The minimal upgrade shape this helper reads; any `V1UpgradeDef` satisfies it. */
export interface UpgradeIconSource {
  readonly id: string;
  readonly effectKind: V1UpgradeEffectKind;
  readonly unlocksToggleKey?: ToggleFeatureKey;
}

/** Sprite icon id for an upgrade row: id override, then unlocked toggle, then its effect kind. */
export function upgradeIconId(upgrade: UpgradeIconSource): SpriteIconId {
  const byId = UPGRADE_ID_ICONS.get(upgrade.id);
  if (byId) return byId;
  if (upgrade.unlocksToggleKey) return TOGGLE_UNLOCK_ICONS[upgrade.unlocksToggleKey];
  return UPGRADE_EFFECT_ICONS[upgrade.effectKind];
}
