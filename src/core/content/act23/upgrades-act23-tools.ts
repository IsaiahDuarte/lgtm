import { invariant } from "../../assert";
import type { ToggleFeatureKey } from "../../domain-types";
import { getAct23Model } from "./models-act23";
import type { Act23UpgradeBranch, Act23UpgradeDef, Act23UpgradeEffectKind } from "./schemas-act23";

interface Act23ToolSpec<Id extends string> {
  readonly id: Id;
  readonly act: 2 | 3;
  readonly branch: Act23UpgradeBranch;
  readonly baseCost: number;
  readonly maxLevel?: number;
  readonly costGrowth?: number;
  readonly changesPlay?: boolean;
  readonly prerequisiteId?: string;
  readonly unlocksModelId?: string;
  readonly unlocksToggleKey?: ToggleFeatureKey;
  readonly effectKind: Act23UpgradeEffectKind;
  readonly effectPerLevel?: number;
}

function act23Tool<const Id extends string>(
  spec: Act23ToolSpec<Id>,
): Act23UpgradeDef & { readonly id: Id } {
  return {
    id: spec.id,
    category: "tools",
    branch: spec.branch,
    act: spec.act,
    currency: "dollars",
    maxLevel: spec.maxLevel ?? 1,
    baseCost: spec.baseCost,
    costGrowth: spec.costGrowth ?? 1,
    changesPlay: spec.changesPlay ?? false,
    requiredCareerLevel: spec.act === 2 ? "mid" : "senior",
    ...(spec.prerequisiteId !== undefined ? { prerequisiteId: spec.prerequisiteId } : {}),
    ...(spec.unlocksModelId !== undefined ? { unlocksModelId: spec.unlocksModelId } : {}),
    ...(spec.unlocksToggleKey !== undefined ? { unlocksToggleKey: spec.unlocksToggleKey } : {}),
    effectKind: spec.effectKind,
    effectPerLevel: spec.effectPerLevel ?? 1,
  };
}

function requireModelCost(modelId: string): number {
  const model = getAct23Model(modelId);
  invariant(model !== undefined, `Missing Act 2-3 model definition: ${modelId}`);
  return model.unlockCostDollars;
}

/**
 * Acts 2 and 3 Tools purchased with team budget ($) (spec-v1.md §4).
 * Covers Max/Enterprise plans, Merge Queue, YOLO & Friday Deploy toggles, Cloud Auto-scale,
 * late Auto-Flow, and the 4 Act 2-3 Quill model unlocks.
 */
export const ACT23_TOOL_UPGRADES = [
  act23Tool({
    id: "quill_agent",
    act: 2,
    branch: "models",
    baseCost: requireModelCost("quill-agent"),
    changesPlay: true,
    prerequisiteId: "quill_chat",
    unlocksModelId: "quill-agent",
    effectKind: "unlock_model",
  }),
  act23Tool({
    id: "max_plan",
    act: 2,
    branch: "tokens",
    baseCost: 5000,
    maxLevel: 28,
    costGrowth: 1.136,
    prerequisiteId: "pro_plan",
    effectKind: "token_cap",
    effectPerLevel: 25,
  }),
  act23Tool({
    id: "yolo_mode_unlock",
    act: 2,
    branch: "safety",
    baseCost: 36000,
    changesPlay: true,
    prerequisiteId: "quill_agent",
    unlocksToggleKey: "yoloMode",
    effectKind: "unlock_toggle",
  }),
  act23Tool({
    id: "friday_deploys_unlock",
    act: 2,
    branch: "safety",
    baseCost: 12000,
    changesPlay: true,
    prerequisiteId: "auto_deploy",
    unlocksToggleKey: "fridayDeploys",
    effectKind: "unlock_toggle",
  }),
  act23Tool({
    id: "merge_queue",
    act: 2,
    branch: "pipeline",
    baseCost: 4200,
    maxLevel: 6,
    costGrowth: 1.65,
    changesPlay: true,
    prerequisiteId: "auto_merge",
    effectKind: "merge_queue_slots",
    effectPerLevel: 1,
  }),
  act23Tool({
    id: "quill_2_turbo",
    act: 2,
    branch: "models",
    baseCost: requireModelCost("quill-2-turbo"),
    changesPlay: true,
    prerequisiteId: "quill_agent",
    unlocksModelId: "quill-2-turbo",
    effectKind: "unlock_model",
  }),
  act23Tool({
    id: "cloud_autoscale",
    act: 2,
    branch: "infra",
    baseCost: 7400,
    maxLevel: 27,
    costGrowth: 1.146,
    prerequisiteId: "more_servers",
    effectKind: "cloud_autoscale_pct",
    effectPerLevel: 0.25,
  }),
  act23Tool({
    id: "enterprise_plan",
    act: 3,
    branch: "tokens",
    baseCost: 12000,
    maxLevel: 28,
    costGrowth: 1.142,
    prerequisiteId: "max_plan",
    effectKind: "token_refill_pct",
    effectPerLevel: 0.19,
  }),
  act23Tool({
    id: "quill_3_reasoning",
    act: 3,
    branch: "models",
    baseCost: requireModelCost("quill-3-reasoning"),
    changesPlay: true,
    unlocksModelId: "quill-3-reasoning",
    effectKind: "unlock_model",
  }),
  act23Tool({
    id: "auto_flow",
    act: 3,
    branch: "prompting",
    baseCost: 115000,
    changesPlay: true,
    prerequisiteId: "deep_focus",
    effectKind: "flow_auto_trigger",
  }),
  act23Tool({
    id: "quill_swarm",
    act: 3,
    branch: "models",
    baseCost: requireModelCost("quill-swarm"),
    changesPlay: true,
    prerequisiteId: "quill_3_reasoning",
    unlocksModelId: "quill-swarm",
    effectKind: "unlock_model",
  }),
] as const satisfies readonly Act23UpgradeDef[];

/** Derived literal union of Act 2-3 Tool upgrade identifiers. */
export type Act23ToolId = (typeof ACT23_TOOL_UPGRADES)[number]["id"];
