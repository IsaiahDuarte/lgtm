import type { ModelTierRole } from "./schemas";

/** Vendor brand name for all non-starter AI coding tiers (V7 §4, locked Option A · Silicon). */
export const BRAND = "Teraflop";

/** Canonical short tier names keyed by architectural role (V7 §4). */
export const TIER_NAMES: Readonly<Record<ModelTierRole, string>> = {
  starter: "Tab-complete",
  fast: "Toaster",
  workhorse: "Workstation",
  heavy: "Mainframe",
  flagship: "Megacluster",
};

/** Returns the unbranded tier name used in compact surfaces like the prompt-stage pill. */
export function tierName(role: ModelTierRole): string {
  return TIER_NAMES[role];
}

/** Returns the branded model name (`Tab-complete` is a feature and is never branded). */
export function brandedName(role: ModelTierRole): string {
  if (role === "starter") return TIER_NAMES.starter;
  return `${BRAND} ${TIER_NAMES[role]}`;
}
