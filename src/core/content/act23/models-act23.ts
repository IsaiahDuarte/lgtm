import { dollars, ratio, seconds, tokens } from "../../units";
import type { ModelDef } from "../schemas";
import type { Act23ModelCapabilityDef } from "./schemas-act23";

/**
 * Acts 2 and 3 Teraflop model tiers (V7 §1.1, §2.2).
 * Completes the 5-tier ladder alongside Act 1's Starter (`tab-complete`) and Fast (`quill-chat`).
 */
export const ACT23_MODELS = [
  {
    id: "quill-agent",
    tier: "workhorse",
    act: 2,
    linesPerHunk: 8,
    beatSec: seconds(1.3),
    streamDurationSec: seconds(1.3),
    weight: 2,
    tokenCost: tokens(9),
    bugChance: ratio(0.18),
    unlockCostDollars: dollars(14000),
    unlockAfterTickets: 21,
    quirk: "wanders",
    quirkTag: "Wanders off. Ships features anyway.",
    storyBeatId: "model_drop_quill_agent",
  },
  {
    id: "quill-3-reasoning",
    tier: "heavy",
    act: 2,
    linesPerHunk: 10,
    beatSec: seconds(1.8),
    streamDurationSec: seconds(1.8),
    weight: 4,
    tokenCost: tokens(23),
    bugChance: ratio(0.11),
    unlockCostDollars: dollars(26000),
    unlockAfterTickets: 30,
    quirk: "overthinks",
    quirkTag: "Thinks deeply. Bills accordingly.",
    storyBeatId: "model_drop_quill_3_reasoning",
  },
  {
    id: "quill-swarm",
    tier: "flagship",
    act: 3,
    linesPerHunk: 10,
    beatSec: seconds(1.4),
    streamDurationSec: seconds(1.4),
    weight: 3,
    tokenCost: tokens(24),
    bugChance: ratio(0.14),
    unlockCostDollars: dollars(60000),
    unlockAfterTickets: 52,
    quirk: "conflicts",
    quirkTag: "Eight of me disagree. Merging.",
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
