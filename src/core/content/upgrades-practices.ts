import type { UpgradeDef, UpgradeEffectKind } from "./schemas";

interface PracticeSpec<Id extends string> {
  readonly id: Id;
  readonly baseCost: number;
  readonly maxLevel?: number;
  readonly costGrowth?: number;
  readonly changesPlay?: boolean;
  readonly effectKind: UpgradeEffectKind;
  readonly effectPerLevel?: number;
}

function practice<const Id extends string>(
  spec: PracticeSpec<Id>,
): UpgradeDef & { readonly id: Id } {
  return {
    id: spec.id,
    category: "practices",
    branch: "safety",
    act: 1,
    currency: "lessons",
    maxLevel: spec.maxLevel ?? 1,
    baseCost: spec.baseCost,
    costGrowth: spec.costGrowth ?? 1,
    changesPlay: spec.changesPlay ?? false,
    requiredCareerLevel: "junior",
    effectKind: spec.effectKind,
    effectPerLevel: spec.effectPerLevel ?? 1,
  };
}

/** Act 1 Engineering Practices purchased with postmortem Lessons. */
export const ACT1_PRACTICE_UPGRADES = [
  practice({ id: "linter", baseCost: 2, changesPlay: true, effectKind: "practice_linter" }),
  practice({
    id: "postmortem_template",
    baseCost: 2,
    maxLevel: 4,
    costGrowth: 1.8,
    effectKind: "postmortem_lessons_mult",
    effectPerLevel: 0.3,
  }),
  practice({ id: "type_check", baseCost: 3, changesPlay: true, effectKind: "practice_typecheck" }),
  practice({
    id: "secret_scanner",
    baseCost: 4,
    changesPlay: true,
    effectKind: "practice_secret_scanner",
  }),
  practice({
    id: "coverage_gate",
    baseCost: 4,
    changesPlay: true,
    effectKind: "practice_coverage_gate",
  }),
] as const satisfies readonly UpgradeDef[];

/** Derived literal union of Act 1 Practice upgrade identifiers. */
export type Act1PracticeId = (typeof ACT1_PRACTICE_UPGRADES)[number]["id"];
