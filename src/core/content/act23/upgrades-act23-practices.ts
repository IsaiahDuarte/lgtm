import type { Act23UpgradeDef, Act23UpgradeEffectKind } from "./schemas-act23";

interface Act23PracticeSpec<Id extends string> {
  readonly id: Id;
  readonly baseCost: number;
  readonly prerequisiteId?: string;
  readonly effectKind: Act23UpgradeEffectKind;
  readonly effectPerLevel?: number;
}

function act23Practice<const Id extends string>(
  spec: Act23PracticeSpec<Id>,
): Act23UpgradeDef & { readonly id: Id } {
  return {
    id: spec.id,
    category: "practices",
    branch: "safety",
    act: 2,
    currency: "lessons",
    maxLevel: 1,
    baseCost: spec.baseCost,
    costGrowth: 1,
    changesPlay: true,
    requiredCareerLevel: "mid",
    ...(spec.prerequisiteId !== undefined ? { prerequisiteId: spec.prerequisiteId } : {}),
    effectKind: spec.effectKind,
    effectPerLevel: spec.effectPerLevel ?? 1,
  };
}

/**
 * Acts 2 and 3 Engineering Practices purchased with postmortem Lessons (spec-v1.md §4).
 * Completes the 9-practice V1 safety toolkit alongside Act 1's 5 practices.
 */
export const ACT23_PRACTICE_UPGRADES = [
  act23Practice({
    id: "staging_env",
    baseCost: 5,
    effectKind: "practice_staging_env",
    effectPerLevel: 0.55,
  }),
  act23Practice({
    id: "feature_flags",
    baseCost: 8,
    effectKind: "practice_feature_flags",
    effectPerLevel: 0.5,
  }),
  act23Practice({
    id: "canary_deploys",
    baseCost: 8,
    prerequisiteId: "staging_env",
    effectKind: "practice_canary_deploys",
    effectPerLevel: 0.96,
  }),
  act23Practice({
    id: "oncall_bot",
    baseCost: 16,
    prerequisiteId: "feature_flags",
    effectKind: "practice_oncall_bot",
  }),
] as const satisfies readonly Act23UpgradeDef[];

/** Derived literal union of Act 2-3 Practice upgrade identifiers. */
export type Act23PracticeId = (typeof ACT23_PRACTICE_UPGRADES)[number]["id"];
