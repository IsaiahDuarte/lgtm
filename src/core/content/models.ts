import { dollars, ratio, seconds, tokens } from "../units";
import type { ModelDef } from "./schemas";

/** Initial Act 1 AI coding models (Parallax Quill family + baseline Tab-complete). */
export const ACT1_MODELS = [
  {
    id: "tab-complete",
    act: 1,
    linesPerHunk: 1,
    streamDurationSec: seconds(1.5),
    tokenCost: tokens(2),
    bugChance: ratio(0.08),
    unlockCostDollars: dollars(0),
    unlockAfterTickets: 0,
    quirk: "none",
  },
  {
    id: "quill-chat",
    act: 1,
    linesPerHunk: 5,
    streamDurationSec: seconds(0.5),
    tokenCost: tokens(3),
    bugChance: ratio(0.3),
    unlockCostDollars: dollars(165),
    unlockAfterTickets: 5,
    quirk: "sycophant",
    storyBeatId: "model_drop_quill_chat",
  },
] as const satisfies readonly ModelDef[];

/** Derived literal union of Act 1 model identifiers. */
export type Act1ModelId = (typeof ACT1_MODELS)[number]["id"];

const ACT1_MODEL_MAP: ReadonlyMap<string, ModelDef> = new Map(
  ACT1_MODELS.map((model) => [model.id, model]),
);

/** Returns the Act 1 ModelDef for a given model ID, or undefined if unknown. */
export function getAct1Model(modelId: string): ModelDef | undefined {
  return ACT1_MODEL_MAP.get(modelId);
}
