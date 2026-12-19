import type { V1UpgradeDef, V1UpgradeEffectKind } from "./content/catalog";

const PERCENT_SCALE = 100;

const PERCENT_EFFECT_KINDS: ReadonlySet<V1UpgradeEffectKind> = new Set<V1UpgradeEffectKind>([
  "token_refill_pct",
  "token_cost_reduction",
  "stream_speed_pct",
  "bug_rate_reduction",
  "review_speed_pct",
  "skim_accuracy",
  "auto_scan_chance",
  "eagle_eye_xp_mult",
  "ci_coverage",
  "postmortem_lessons_mult",
  "flow_fill_pct",
  "cloud_autoscale_pct",
  "incident_mttr_pct",
  "arr_per_user_pct",
  "growth_per_feature_pct",
  "churn_resistance_pct",
  "review_bot_catch_pct",
  "practice_staging_env",
  "practice_feature_flags",
  "practice_canary_deploys",
  "pair_agent_lite",
  "fine_tune_reviewer_pct",
]);

/** Formats an upgrade's numeric `effectPerLevel` for `{{effect}}` copy placeholders. */
export function formatUpgradeEffect(def: V1UpgradeDef): string {
  if (PERCENT_EFFECT_KINDS.has(def.effectKind)) {
    return String(Math.round(def.effectPerLevel * PERCENT_SCALE));
  }
  return String(def.effectPerLevel);
}
