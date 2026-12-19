import { brandedName } from "../core/content/brand";
import { getModelDef } from "../core/content/catalog";
import type { ModelTierRole } from "../core/content/schemas";
import type { CareerLevel } from "../core/domain-types";
import { getTierSnapshot } from "../core/selectors/tier-selectors";
import type { GameState } from "../core/state";

/** Display label per career level (header row 2, perf review). */
export const CAREER_LABELS: Readonly<Record<CareerLevel, string>> = {
  junior: "Junior",
  mid: "Mid",
  senior: "Senior",
};

/** Live V7 Speed & Weight summary displayed on model unlock shop rows (`branch === "models"`). */
export interface ModelTierRowMeta {
  readonly role: ModelTierRole;
  readonly speedText: string;
  readonly weightText: string;
  readonly summaryText: string;
}

const COMPACT_SPEED = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** Human model label derived from brand.ts + model-tiers.ts; unknown ids title-case cleanly. */
export function formatModelName(modelId: string): string {
  const model = getModelDef(modelId);
  if (model !== undefined) return brandedName(model.tier);
  return modelId
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function formatTierWeight(weight: number, lanes: number, isFinaleMax: boolean): string {
  if (isFinaleMax) return "×∞";
  let num: string;
  if (weight >= 10) {
    num = String(Math.round(weight));
  } else {
    const rounded = Math.round(weight * 10) / 10;
    num = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  }
  return lanes > 1 ? `×${num} · ${String(lanes)} lanes` : `×${num}`;
}

/** Projects live Speed (`tok/s`) and Weight (`×N`) for any model unlock row via `getTierSnapshot`. */
export function buildModelTierMeta(
  state: GameState,
  modelId: string,
): ModelTierRowMeta | undefined {
  const probe: GameState = state.model.unlockedModelIds.includes(modelId)
    ? state
    : {
        ...state,
        model: { ...state.model, unlockedModelIds: [...state.model.unlockedModelIds, modelId] },
      };
  const opt = getTierSnapshot(probe).unlocked.find((item) => item.modelId === modelId);
  if (opt === undefined) return undefined;
  const speedText = `${COMPACT_SPEED.format(Math.max(0, Math.round(opt.speedTokPerSec)))} tok/s`;
  const weightText = formatTierWeight(opt.weight, opt.lanes, opt.isFinaleMax);
  return {
    role: opt.role,
    speedText,
    weightText,
    summaryText: `Speed ${speedText} · ${weightText}`,
  };
}
