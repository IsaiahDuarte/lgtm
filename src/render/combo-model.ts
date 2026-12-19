/**
 * Pure Ship Streak combo copy (spec §1.2): the dock chip text (`×2.4`), tier attribute, rail fill,
 * tier-up stamp (`COMBO ×3`, `×5 MAX`) and the combo-lost line. Reads core's `ComboView` only.
 */
import type { ComboTier, ComboView } from "../core/selectors/v6-selectors";
import type { DockPrimary } from "./dock-types";

/** `data-tier` values for the four combo tiers. */
export type ComboTierAttr = "0" | "1" | "3" | "5";

const TIER_ATTR: Readonly<Record<ComboTier, ComboTierAttr>> = { 0: "0", 1: "1", 3: "3", 5: "5" };

/** Rail + chip paint for one frame. `chip` is null while the combo is hidden (count < 2). */
export interface ComboPaint {
  readonly visible: boolean;
  readonly chip: string | null;
  readonly tier: ComboTierAttr;
  readonly fill: string;
  readonly isHot: boolean;
}

/** `×2.4` (the `Combo ` prefix is CSS-only on a wide dock). */
export function comboChipText(mult: number): string {
  return `×${mult.toFixed(1)}`;
}

/** Everything the meter writes for the current combo snapshot. */
export function comboPaint(combo: ComboView): ComboPaint {
  return {
    visible: combo.visible,
    chip: combo.visible ? comboChipText(combo.mult) : null,
    tier: TIER_ATTR[combo.tier],
    fill: Math.min(1, Math.max(0, combo.fill01)).toFixed(3),
    isHot: combo.isHot,
  };
}

/** The tier-up stamp: `COMBO ×3`, and `×5 MAX` at the cap. */
export function comboTierUpText(tier: ComboTier, mult: number): string {
  return tier === 5 ? "×5 MAX" : `COMBO ${comboChipText(mult)}`;
}

/** The struck-through chip shown for 900 ms after a break (`Combo lost` under reduced motion). */
export function comboLostText(previousMult: number, reducedMotion: boolean): string {
  return reducedMotion ? "Combo lost" : `✗ ${comboChipText(previousMult)}`;
}

/** True when the tier rose between two snapshots (the moment for the chip bump + pop). */
export function isTierUp(previous: ComboTier, next: ComboTier): boolean {
  return next > previous;
}

function streakMultiplier(chip: string | null): number {
  if (chip === null) return 0;
  const parsed = Number.parseFloat(chip.replace(/^×/, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Puts the combo multiplier in the primary key's chip in every approve state while it shows; the
 * paid multiplier is max(LGTM streak, combo), so an existing higher streak keeps the chip.
 */
export function withComboChip(primary: DockPrimary, combo: ComboView): DockPrimary {
  if (!combo.visible || primary.focus === "done") return primary;
  if (combo.mult < streakMultiplier(primary.streak)) return primary;
  const chip = comboChipText(combo.mult);
  if (primary.streak === chip) return primary;
  const ariaLabel = primary.streak
    ? primary.ariaLabel.replace(`streak ${primary.streak}`, `combo ${chip}`)
    : primary.ariaLabel.replace(primary.label, `${primary.label} combo ${chip}`);
  return { ...primary, streak: chip, ariaLabel };
}
