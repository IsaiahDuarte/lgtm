/** Pure view-model projection for the V7 prompt-stage model tier switcher (§2.5, §2.5.1, §2.6). */
import type { ModelTierRole } from "../core/content/schemas";
import type { ModelId, UpgradeId } from "../core/domain-types";
import { getTierSnapshot } from "../core/selectors/tier-selectors";
import type { TierOptionSnapshot, TierSnapshot } from "../core/selectors/tier-selectors";
import type { GameState } from "../core/state";
import { compactCount, compactDollars } from "./objective-model";

export const DRY_CUE_DWELL_MS = 1100;
export const STRIP_IDLE_COLLAPSE_MS = 5000;

export interface TierStripTile {
  readonly modelId: ModelId;
  readonly role: ModelTierRole;
  readonly iconId: `tier-${ModelTierRole}`;
  readonly speedCompact: string;
  readonly weightCompact: string;
  readonly desktopLabel: string;
  readonly affordable: boolean;
  readonly selected: boolean;
  readonly ariaLabel: string;
}

export interface TierPillModel {
  readonly pillVisible: boolean;
  readonly currentIconId: `tier-${ModelTierRole}`;
  readonly currentName: string;
  readonly stanceActive: boolean;
  readonly isFinaleMax: boolean;
  readonly pillAriaLabel: string;
  readonly dryCueEligible: boolean;
  readonly tiles: readonly TierStripTile[];
  readonly ghost: {
    readonly upgradeId: UpgradeId;
    readonly name: string;
    readonly priceText: string;
    readonly ariaLabel: string;
  } | null;
}

function weightNum(weight: number): string {
  if (weight >= 10) return String(Math.round(weight));
  const r = Math.round(weight * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

function compactWeight(opt: TierOptionSnapshot, wNum: string): string {
  if (opt.isFinaleMax) return "×∞";
  return Math.round(opt.weight * 10) > 10 ? `×${wNum}` : "";
}

function mapTile(opt: TierOptionSnapshot): TierStripTile {
  const speed = compactCount(opt.speedTokPerSec);
  const wNum = weightNum(opt.weight);
  const w = opt.isFinaleMax ? "×∞" : `×${wNum}`;
  const aria = `${opt.name}, ${speed} tokens per second, weight ${opt.isFinaleMax ? "maximum" : wNum}`;
  return {
    modelId: opt.modelId,
    role: opt.role,
    iconId: `tier-${opt.role}`,
    speedCompact: speed,
    weightCompact: compactWeight(opt, wNum),
    desktopLabel: `${opt.name} · ${speed} tok/s · ${w}`,
    affordable: opt.affordable,
    selected: opt.selected,
    ariaLabel: opt.affordable ? aria : `${aria}, needs ${String(opt.tokenCost)} tokens`,
  };
}

/** Projects a core TierSnapshot into pill, strip tiles, ghost tile, and factual aria copy. */
export function projectTierPill(snap: TierSnapshot): TierPillModel {
  const { current: cur, nextLocked: next } = snap;
  const speed = compactCount(cur.speedTokPerSec);
  const tail = cur.isFinaleMax ? "" : " Tap to switch.";
  const base = `Model: ${cur.name}, ${speed} tokens per second, weight ${cur.isFinaleMax ? "maximum" : weightNum(cur.weight)}.${tail}`;
  const dry = !cur.affordable && snap.dryCueReadyName !== null;
  const price = next ? compactDollars(next.costDollars) : "";
  const aria = `Next model: ${next?.name ?? ""}, ${price}. Open Upgrades.`;
  return {
    pillVisible: snap.pillVisible,
    currentIconId: `tier-${cur.role}`,
    currentName: cur.name,
    stanceActive: snap.stanceActive,
    isFinaleMax: cur.isFinaleMax,
    pillAriaLabel: dry
      ? `${base} ${cur.name} needs ${String(cur.tokenCost)} tokens. ${snap.dryCueReadyName} is ready.`
      : base,
    dryCueEligible: snap.dryCueEligible,
    tiles: snap.unlocked.map(mapTile),
    ghost: next
      ? { upgradeId: next.upgradeId, name: next.name, priceText: price, ariaLabel: aria }
      : null,
  };
}

export const buildTierPillModel = (s: GameState): TierPillModel =>
  projectTierPill(getTierSnapshot(s));
