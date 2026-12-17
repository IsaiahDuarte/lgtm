import { invariant } from "../assert";
import { getAct1Model } from "./models";
import type { UpgradeBranch, UpgradeDef, UpgradeEffectKind } from "./schemas";

interface ToolSpec<Id extends string> {
  readonly id: Id;
  readonly branch: UpgradeBranch;
  readonly baseCost: number;
  readonly maxLevel?: number;
  readonly costGrowth?: number;
  readonly changesPlay?: boolean;
  readonly prerequisiteId?: string;
  readonly unlocksModelId?: string;
  readonly effectKind: UpgradeEffectKind;
  readonly effectPerLevel?: number;
}

function tool<const Id extends string>(spec: ToolSpec<Id>): UpgradeDef & { readonly id: Id } {
  return {
    id: spec.id,
    category: "tools",
    branch: spec.branch,
    act: 1,
    currency: "dollars",
    maxLevel: spec.maxLevel ?? 1,
    baseCost: spec.baseCost,
    costGrowth: spec.costGrowth ?? 1,
    changesPlay: spec.changesPlay ?? false,
    requiredCareerLevel: "junior",
    ...(spec.prerequisiteId !== undefined ? { prerequisiteId: spec.prerequisiteId } : {}),
    ...(spec.unlocksModelId !== undefined ? { unlocksModelId: spec.unlocksModelId } : {}),
    effectKind: spec.effectKind,
    effectPerLevel: spec.effectPerLevel ?? 1,
  };
}

const quillChatModel = getAct1Model("quill-chat");
invariant(quillChatModel !== undefined, "Missing Act 1 model definition: quill-chat");

/**
 * Act 1 Tools purchased with team budget ($).
 * Model unlocks live here (`effectKind: "unlock_model"`) so they surface in the flat Tools list
 * and Quick-Buy strip while `SelectModel` switches among already-unlocked models.
 */
export const ACT1_TOOL_UPGRADES = [
  tool({
    id: "context_boost",
    branch: "prompting",
    baseCost: 8,
    maxLevel: 15,
    costGrowth: 1.56,
    effectKind: "lines_per_hunk",
  }),
  tool({
    id: "plus_plan",
    branch: "tokens",
    baseCost: 16,
    maxLevel: 12,
    costGrowth: 1.56,
    effectKind: "token_cap",
    effectPerLevel: 10,
  }),
  tool({
    id: "fast_stream",
    branch: "prompting",
    baseCost: 24,
    maxLevel: 14,
    costGrowth: 1.54,
    effectKind: "stream_speed_pct",
    effectPerLevel: 0.2,
  }),
  tool({
    id: "more_servers",
    branch: "infra",
    baseCost: 34,
    maxLevel: 18,
    costGrowth: 1.44,
    effectKind: "server_capacity",
    effectPerLevel: 400,
  }),
  tool({
    id: "auto_commit",
    branch: "pipeline",
    baseCost: 100,
    changesPlay: true,
    effectKind: "auto_commit",
  }),
  tool({
    id: "pro_plan",
    branch: "tokens",
    baseCost: 65,
    maxLevel: 12,
    costGrowth: 1.56,
    prerequisiteId: "plus_plan",
    effectKind: "token_refill_pct",
    effectPerLevel: 0.25,
  }),
  tool({
    id: "dnd_mode",
    branch: "safety",
    baseCost: 85,
    maxLevel: 8,
    costGrowth: 1.6,
    effectKind: "dnd_banner_cooldown",
    effectPerLevel: 10,
  }),
  tool({
    id: "quill_chat",
    branch: "models",
    baseCost: quillChatModel.unlockCostDollars,
    changesPlay: true,
    unlocksModelId: quillChatModel.id,
    effectKind: "unlock_model",
  }),
  tool({
    id: "ci_pipeline",
    branch: "pipeline",
    baseCost: 700,
    changesPlay: true,
    prerequisiteId: "auto_commit",
    effectKind: "enable_ci",
  }),
  tool({
    id: "auto_merge",
    branch: "pipeline",
    baseCost: 950,
    changesPlay: true,
    prerequisiteId: "ci_pipeline",
    effectKind: "auto_merge",
  }),
  tool({
    id: "auto_deploy",
    branch: "pipeline",
    baseCost: 1450,
    changesPlay: true,
    prerequisiteId: "auto_merge",
    effectKind: "auto_deploy",
  }),
] as const satisfies readonly UpgradeDef[];

/** Derived literal union of Act 1 Tool upgrade identifiers. */
export type Act1ToolId = (typeof ACT1_TOOL_UPGRADES)[number]["id"];
