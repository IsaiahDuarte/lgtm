import type { UpgradeBranch, UpgradeDef, UpgradeEffectKind } from "./schemas";

interface SkillSpec<Id extends string> {
  readonly id: Id;
  readonly branch: UpgradeBranch;
  readonly baseCost: number;
  readonly maxLevel?: number;
  readonly costGrowth?: number;
  readonly changesPlay?: boolean;
  readonly prerequisiteId?: string;
  readonly effectKind: UpgradeEffectKind;
  readonly effectPerLevel?: number;
}

function skill<const Id extends string>(spec: SkillSpec<Id>): UpgradeDef & { readonly id: Id } {
  return {
    id: spec.id,
    category: "skills",
    branch: spec.branch,
    act: 1,
    currency: "xp",
    maxLevel: spec.maxLevel ?? 1,
    baseCost: spec.baseCost,
    costGrowth: spec.costGrowth ?? 1,
    changesPlay: spec.changesPlay ?? false,
    requiredCareerLevel: "junior",
    ...(spec.prerequisiteId !== undefined ? { prerequisiteId: spec.prerequisiteId } : {}),
    effectKind: spec.effectKind,
    effectPerLevel: spec.effectPerLevel ?? 1,
  };
}

/** Act 1 Junior Skill Tree nodes and Flow State upgrades purchased with XP. */
export const ACT1_SKILL_UPGRADES = [
  skill({
    id: "review_speed",
    branch: "reviewing",
    baseCost: 20,
    maxLevel: 6,
    costGrowth: 1.65,
    effectKind: "review_speed_pct",
    effectPerLevel: 0.45,
  }),
  skill({
    id: "bigger_hunks",
    branch: "prompting",
    baseCost: 24,
    maxLevel: 4,
    costGrowth: 1.8,
    effectKind: "lines_per_hunk",
  }),
  skill({
    id: "unit_tests",
    branch: "testing",
    baseCost: 30,
    maxLevel: 5,
    costGrowth: 1.75,
    effectKind: "ci_coverage",
    effectPerLevel: 0.16,
  }),
  skill({
    id: "prompt_efficiency",
    branch: "prompting",
    baseCost: 30,
    maxLevel: 4,
    costGrowth: 1.85,
    effectKind: "token_cost_reduction",
    effectPerLevel: 0.12,
  }),
  skill({
    id: "skim_accuracy",
    branch: "reviewing",
    baseCost: 35,
    maxLevel: 4,
    costGrowth: 1.8,
    changesPlay: true,
    effectKind: "skim_accuracy",
    effectPerLevel: 0.08,
  }),
  skill({
    id: "coffee_pot",
    branch: "prompting",
    baseCost: 35,
    maxLevel: 4,
    costGrowth: 1.8,
    effectKind: "flow_fill_pct",
    effectPerLevel: 0.25,
  }),
  skill({
    id: "clear_spec",
    branch: "prompting",
    baseCost: 15,
    maxLevel: 5,
    costGrowth: 1.55,
    effectKind: "bug_rate_reduction",
    effectPerLevel: 0.1,
  }),
  skill({
    id: "eagle_eye",
    branch: "reviewing",
    baseCost: 45,
    maxLevel: 4,
    costGrowth: 1.9,
    prerequisiteId: "review_speed",
    effectKind: "eagle_eye_xp_mult",
    effectPerLevel: 0.35,
  }),
  skill({
    id: "flaky_retry",
    branch: "testing",
    baseCost: 55,
    prerequisiteId: "unit_tests",
    effectKind: "ci_flaky_retry",
  }),
  skill({
    id: "deep_focus",
    branch: "prompting",
    baseCost: 60,
    maxLevel: 3,
    costGrowth: 2.0,
    prerequisiteId: "coffee_pot",
    effectKind: "flow_duration_sec",
    effectPerLevel: 3,
  }),
  skill({
    id: "bug_sense",
    branch: "reviewing",
    baseCost: 65,
    changesPlay: true,
    prerequisiteId: "review_speed",
    effectKind: "bug_sense",
  }),
  skill({
    id: "tdd_habit",
    branch: "testing",
    baseCost: 90,
    changesPlay: true,
    prerequisiteId: "unit_tests",
    effectKind: "ci_catches_stubs",
  }),
] as const satisfies readonly UpgradeDef[];

/** Derived literal union of Act 1 Skill upgrade identifiers. */
export type Act1SkillId = (typeof ACT1_SKILL_UPGRADES)[number]["id"];
