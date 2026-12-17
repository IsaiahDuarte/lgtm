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
    id: "fast_mttr",
    act: 2,
    branch: "ops",
    baseCost: 140,
    maxLevel: 5,
    costGrowth: 1.75,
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
    baseCost: 160,
    maxLevel: 5,
    costGrowth: 1.8,
    effectKind: "arr_per_user_pct",
    effectPerLevel: 0.2,
  }),
  act23Skill({
    id: "viral_loop",
    act: 2,
    branch: "product",
    baseCost: 220,
    maxLevel: 5,
    costGrowth: 1.85,
    effectKind: "growth_per_feature_pct",
    effectPerLevel: 0.18,
  }),
  act23Skill({
    id: "retention_shield",
    act: 2,
    branch: "product",
    baseCost: 300,
    maxLevel: 4,
    costGrowth: 1.9,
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
    baseCost: 650,
    maxLevel: 5,
    costGrowth: 1.85,
    changesPlay: true,
    effectKind: "review_bot_catch_pct",
    effectPerLevel: 0.12,
  }),
  act23Skill({
    id: "mentor_theo",
    act: 3,
    branch: "delegation",
    baseCost: 780,
    maxLevel: 5,
    costGrowth: 1.8,
    changesPlay: true,
    effectKind: "mentor_theo_xp_rate",
    effectPerLevel: 12,
  }),
  act23Skill({
    id: "swarm_lanes",
    act: 3,
    branch: "delegation",
    baseCost: 950,
    maxLevel: 6,
    costGrowth: 1.95,
    changesPlay: true,
    prerequisiteId: "review_bot",
    effectKind: "swarm_lanes",
    effectPerLevel: 1,
  }),
] as const satisfies readonly Act23UpgradeDef[];

/** Derived literal union of Act 2-3 Skill upgrade identifiers. */
export type Act23SkillId = (typeof ACT23_SKILL_UPGRADES)[number]["id"];
