import type { Act23UpgradeBranch, Act23UpgradeDef, Act23UpgradeEffectKind } from "./schemas-act23";

interface Act23SkillSpec<Id extends string> {
  readonly id: Id;
  readonly act: 2 | 3;
  readonly branch: Extract<Act23UpgradeBranch, "ops" | "product" | "delegation">;
  readonly baseCost: number;
  readonly maxLevel?: number;
  readonly costGrowth?: number;
  readonly changesPlay?: boolean;
  readonly prerequisiteId?: string;
  readonly effectKind: Act23UpgradeEffectKind;
  readonly effectPerLevel?: number;
}

function act23Skill<const Id extends string>(
  spec: Act23SkillSpec<Id>,
): Act23UpgradeDef & { readonly id: Id } {
  return {
    id: spec.id,
    category: "skills",
    branch: spec.branch,
    act: spec.act,
    currency: "xp",
    maxLevel: spec.maxLevel ?? 1,
    baseCost: spec.baseCost,
    costGrowth: spec.costGrowth ?? 1,
    changesPlay: spec.changesPlay ?? false,
    requiredCareerLevel: spec.act === 2 ? "mid" : "senior",
    ...(spec.prerequisiteId !== undefined ? { prerequisiteId: spec.prerequisiteId } : {}),
    effectKind: spec.effectKind,
    effectPerLevel: spec.effectPerLevel ?? 1,
  };
}

/**
 * Mid (Act 2: Ops, Product) and Senior (Act 3: Delegation) Skill Tree nodes purchased with XP
 * (spec-v1.md §4). Skills persist across the Act 2 -> 3 job hop, so prerequisites never depend
 * on resettable Tool upgrades.
 */
export const ACT23_SKILL_UPGRADES = [
  act23Skill({
    id: "auto_scan",
    act: 2,
    branch: "ops",
    baseCost: 160,
    maxLevel: 4,
    costGrowth: 1.85,
    changesPlay: true,
    prerequisiteId: "skim_accuracy",
    effectKind: "auto_scan_chance",
    effectPerLevel: 0.12,
  }),
  act23Skill({
    id: "fast_mttr",
    act: 2,
    branch: "ops",
    baseCost: 100,
    maxLevel: 16,
    costGrowth: 1.13,
    effectKind: "incident_mttr_pct",
    effectPerLevel: 0.15,
  }),
  act23Skill({
    id: "page_warning",
    act: 2,
    branch: "ops",
    baseCost: 180,
    maxLevel: 3,
    costGrowth: 1.85,
    effectKind: "page_warning_sec",
    effectPerLevel: 3,
  }),
  act23Skill({
    id: "runbooks",
    act: 2,
    branch: "ops",
    baseCost: 260,
    maxLevel: 3,
    costGrowth: 1.9,
    changesPlay: true,
    prerequisiteId: "fast_mttr",
    effectKind: "runbook_triage_assist",
    effectPerLevel: 1,
  }),
  act23Skill({
    id: "auto_rollback",
    act: 2,
    branch: "ops",
    baseCost: 420,
    changesPlay: true,
    prerequisiteId: "runbooks",
    effectKind: "auto_rollback",
  }),
  act23Skill({
    id: "pricing_tiers",
    act: 2,
    branch: "product",
    baseCost: 110,
    maxLevel: 20,
    costGrowth: 1.11,
    effectKind: "arr_per_user_pct",
    effectPerLevel: 0.05,
  }),
  act23Skill({
    id: "viral_loop",
    act: 2,
    branch: "product",
    baseCost: 130,
    maxLevel: 20,
    costGrowth: 1.11,
    effectKind: "growth_per_feature_pct",
    effectPerLevel: 0.05,
  }),
  act23Skill({
    id: "retention_shield",
    act: 2,
    branch: "product",
    baseCost: 150,
    maxLevel: 14,
    costGrowth: 1.13,
    prerequisiteId: "pricing_tiers",
    effectKind: "churn_resistance_pct",
    effectPerLevel: 0.15,
  }),
  act23Skill({
    id: "perf_eye",
    act: 3,
    branch: "delegation",
    baseCost: 520,
    changesPlay: true,
    prerequisiteId: "bug_sense",
    effectKind: "senior_perf_review",
  }),
  act23Skill({
    id: "review_bot",
    act: 3,
    branch: "delegation",
    baseCost: 280,
    maxLevel: 5,
    costGrowth: 1.55,
    changesPlay: true,
    effectKind: "review_bot_catch_pct",
    effectPerLevel: 0.12,
  }),
  act23Skill({
    id: "mentor_theo",
    act: 3,
    branch: "delegation",
    baseCost: 120,
    maxLevel: 24,
    costGrowth: 1.09,
    changesPlay: true,
    effectKind: "mentor_theo_xp_rate",
    effectPerLevel: 12,
  }),
  act23Skill({
    id: "swarm_lanes",
    act: 3,
    branch: "delegation",
    baseCost: 200,
    maxLevel: 6,
    costGrowth: 1.3,
    changesPlay: true,
    prerequisiteId: "review_bot",
    effectKind: "swarm_lanes",
    effectPerLevel: 1,
  }),
] as const satisfies readonly Act23UpgradeDef[];

/** Derived literal union of Act 2-3 Skill upgrade identifiers. */
export type Act23SkillId = (typeof ACT23_SKILL_UPGRADES)[number]["id"];
