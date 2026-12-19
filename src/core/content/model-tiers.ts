import { seconds } from "../units";
import type { ModelTierRole } from "./schemas";

/** Canonical progression order of the 5 V7 model tiers (V7 §1.1). */
export const TIER_ORDER = [
  "starter",
  "fast",
  "workhorse",
  "heavy",
  "flagship",
] as const satisfies readonly ModelTierRole[];

/** Zero-based ordinal rank of each tier for comparisons, sorting, and audio seeding. */
export const TIER_RANK: Readonly<Record<ModelTierRole, number>> = {
  starter: 0,
  fast: 1,
  workhorse: 2,
  heavy: 3,
  flagship: 4,
};

/** Minimum readable prompt beat in seconds; excess speed overflows into Weight (V7 §2.3). */
export const BEAT_MIN = seconds(1.1);

/** Maximum prompt beat in seconds so Careful stance never feels sluggish (V7 §2.3, §5.3). */
export const BEAT_MAX = seconds(2.4);

/** Display tokens-per-line factor used for Speed (`tok/s`) readouts (V7 §2.1). */
export const TOKENS_PER_LINE = 10;

/**
 * Legacy model storage ID aliases resolved silently during lookup and v2->v3 save migration
 * (V7 §5.7). Retired `quill-2-turbo` maps directly to Heavyweight (`quill-3-reasoning`).
 */
export const LEGACY_MODEL_ALIASES: Readonly<Record<string, string>> = {
  "quill-2-turbo": "quill-3-reasoning",
};

/** Canonical storage model ID backing each architectural tier role (storage IDs are never renamed). */
export const MODEL_ID_BY_TIER: Readonly<Record<ModelTierRole, string>> = {
  starter: "tab-complete",
  fast: "quill-chat",
  workhorse: "quill-agent",
  heavy: "quill-3-reasoning",
  flagship: "quill-swarm",
};

const TIER_BY_MODEL_ID: Readonly<Record<string, ModelTierRole>> = {
  "tab-complete": "starter",
  "quill-chat": "fast",
  "quill-agent": "workhorse",
  "quill-3-reasoning": "heavy",
  "quill-swarm": "flagship",
};

/** Resolves any legacy model storage ID alias to its canonical V7 storage ID. */
export function resolveModelId(id: string): string {
  return LEGACY_MODEL_ALIASES[id] ?? id;
}

/** Returns the architectural ModelTierRole for a storage model ID (resolving legacy aliases). */
export function tierOf(modelId: string): ModelTierRole {
  return TIER_BY_MODEL_ID[resolveModelId(modelId)] ?? "starter";
}
