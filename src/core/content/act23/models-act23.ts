import { dollars, ratio, seconds, tokens } from "../../units";
import type { ModelDef } from "../schemas";
import type { Act23ModelCapabilityDef } from "./schemas-act23";

/**
 * Acts 2 and 3 Parallax Quill model tiers (spec-v1.md §4).
 * Completes the 6-model V1 roster alongside Act 1's `tab-complete` and `quill-chat`.
 */
export const ACT23_MODELS = [
  {
    id: "quill-agent",
    act: 2,
    linesPerHunk: 6,
    streamDurationSec: seconds(0.45),
    tokenCost: tokens(4),
    bugChance: ratio(0.24),
    unlockCostDollars: dollars(1200),
    unlockAfterTickets: 21,
    quirk: "wanders",
    storyBeatId: "model_drop_quill_agent",
  },
  {
    id: "quill-2-turbo",
    act: 2,
    linesPerHunk: 8,
    streamDurationSec: seconds(0.225),
    tokenCost: tokens(2),
    bugChance: ratio(0.28),
    unlockCostDollars: dollars(6500),
    unlockAfterTickets: 26,
    quirk: "deletes_tests",
    storyBeatId: "model_drop_quill_2_turbo",
  },
  {
    id: "quill-3-reasoning",
    act: 3,
    linesPerHunk: 10,
    streamDurationSec: seconds(0.8),
    tokenCost: tokens(8),
    bugChance: ratio(0.07),
    unlockCostDollars: dollars(18000),
    unlockAfterTickets: 45,
    quirk: "overthinks",
    storyBeatId: "model_drop_quill_3_reasoning",
  },
  {
    id: "quill-swarm",
    act: 3,
    linesPerHunk: 10,
    streamDurationSec: seconds(0.35),
    tokenCost: tokens(12),
    bugChance: ratio(0.26),
    unlockCostDollars: dollars(65000),
    unlockAfterTickets: 51,
    quirk: "conflicts",
    storyBeatId: "model_drop_quill_swarm",
  },
] as const satisfies readonly ModelDef[];

/** Derived literal union of Act 2-3 model identifiers. */
export type Act23ModelId = (typeof ACT23_MODELS)[number]["id"];

/**
 * Runtime capability metadata for Act 2-3 models (auto-prompting, Thinking... bubble, Swarm lanes).
 * Keeps special model behaviors data-driven so core logic carries zero magic numbers.
 */
export const ACT23_MODEL_CAPABILITIES = {
  "quill-agent": {
    autoPrompts: true,
    baseSwarmLanes: 1,
    maxSwarmLanes: 1,
    showsThinkingBubble: false,
    overthinkStallSec: seconds(0),
  },
  "quill-2-turbo": {
    autoPrompts: true,
    baseSwarmLanes: 1,
    maxSwarmLanes: 1,
    showsThinkingBubble: false,
    overthinkStallSec: seconds(0),
  },
  "quill-3-reasoning": {
    autoPrompts: true,
    baseSwarmLanes: 1,
    maxSwarmLanes: 1,
    showsThinkingBubble: true,
    overthinkStallSec: seconds(0.5),
  },
  "quill-swarm": {
    autoPrompts: true,
    baseSwarmLanes: 2,
    maxSwarmLanes: 8,
    showsThinkingBubble: false,
    overthinkStallSec: seconds(0),
  },
} as const satisfies Readonly<Record<Act23ModelId, Act23ModelCapabilityDef>>;

const ACT23_MODEL_MAP: ReadonlyMap<string, ModelDef> = new Map(
  ACT23_MODELS.map((model) => [model.id, model]),
);

/** Returns the Act 2-3 ModelDef for a given model ID, or undefined if unknown. */
export function getAct23Model(modelId: string): ModelDef | undefined {
  return ACT23_MODEL_MAP.get(modelId);
}
