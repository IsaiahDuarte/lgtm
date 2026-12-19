import { tierOf, TIER_RANK } from "../content/model-tiers";
import type { ModelTierRole } from "../content/schemas";
import { getAgentRoleDef, getTierRoleProfile } from "../content/v9/agent-roles";
import type { TierRoleProfile } from "../content/v9/agent-roles";
import { getPostmortemDraftPerk } from "../content/v9/endless-okrs";
import { sumUpgradeEffect } from "../formulas";
import type { GameState } from "../state";
import { createDefaultEra2Seats, createDefaultEra3Seats } from "../state-v9";
import type { AgentRoleId, RoleSeatState } from "../state-v9";
import { reject } from "../step-result";
import type { StepResult } from "../step-result";
import { ratio } from "../units";
import type { Ratio } from "../units";

const MAX_REVIEWER_CATCH_RATE = 0.96;
const BASE_ERA3_ENABLED_SEATS = 5;
const MAX_ERA3_SEATS = 8;

/** Returns the V9 content role behavior profile for a Teraflop model tier. */
export function getTierAgentProfile(tier: ModelTierRole): TierRoleProfile {
  return getTierRoleProfile(tier);
}

/** Lists all Teraflop tiers currently unlocked by the player, highest tier first. */
export function getOwnedModelTiers(state: GameState): readonly ModelTierRole[] {
  const seen = new Set<ModelTierRole>([tierOf(state.model.activeModelId)]);
  for (const id of state.model.unlockedModelIds) {
    seen.add(tierOf(id));
  }
  return [...seen].sort((a, b) => TIER_RANK[b] - TIER_RANK[a]);
}

/** Returns all active (enabled + staffed) seats matching an optional role filter. */
export function getActiveSeatsByRole(
  state: GameState,
  role?: AgentRoleId,
): readonly RoleSeatState[] {
  return state.v9.org.seats.filter(
    (seat) => seat.enabled && seat.tier !== null && (role === undefined || seat.role === role),
  );
}

/** Sums a specific Postmortem perk effect across all picked Endless postmortem perks. */
export function sumPostmortemPerkEffect(
  state: GameState,
  effectKind: NonNullable<ReturnType<typeof getPostmortemDraftPerk>>["effectKind"],
): number {
  let total = 0;
  for (const perkId of state.v9.endless.pickedPostmortemPerks) {
    const def = getPostmortemDraftPerk(perkId);
    if (def?.effectKind === effectKind) total += def.effectValue;
  }
  return total;
}

/** Computes the shared token budget split across all currently staffed Org seats. */
export function computeOrgTokenBudgetSplit(state: GameState): {
  readonly activeSeatCount: number;
  readonly totalWeight: number;
  readonly perSeatShare: Ratio;
} {
  const active = getActiveSeatsByRole(state);
  if (active.length === 0) {
    return { activeSeatCount: 0, totalWeight: 0, perSeatShare: ratio(1) };
  }
  let totalWeight = 0;
  for (const seat of active) {
    totalWeight += getAgentRoleDef(seat.role).tokenShareWeight;
  }
  const discount = Math.min(0.48, sumPostmortemPerkEffect(state, "seat_token_discount_pct"));
  const effectiveWeight = Math.max(1, totalWeight * (1 - discount));
  return {
    activeSeatCount: active.length,
    totalWeight: effectiveWeight,
    perSeatShare: ratio(1 / effectiveWeight),
  };
}

/** Computes total catches recorded in Teach-the-Bot history plus review catches. */
export function totalCatchHistoryCount(state: GameState): number {
  let sum = 0;
  for (const val of Object.values(state.v9.teach.catchesByBugType)) {
    sum += val;
  }
  return Math.max(sum, state.stats.bugsCaughtByReview);
}

/** Computes fallible Reviewer catch rate for a seated tier, boosted by Fine-Tune Reviewer + history. */
export function effectiveReviewerSeatCatchRate(state: GameState, tier: ModelTierRole): Ratio {
  const base = getTierRoleProfile(tier).reviewerCatchRate;
  const fineTuneUpgrade = sumUpgradeEffect(state, "fine_tune_reviewer_pct");
  const historyBoost = Math.min(0.05, totalCatchHistoryCount(state) * 0.0015);
  const fineTuneBonus =
    fineTuneUpgrade > 0 || state.v9.org.fineTuneLevel > 0
      ? Math.min(0.16, fineTuneUpgrade + state.v9.org.fineTuneLevel * 0.02 + historyBoost)
      : 0;
  const perkBonus = sumPostmortemPerkEffect(state, "reviewer_catch_pct");
  return ratio(Math.min(MAX_REVIEWER_CATCH_RATE, base + fineTuneBonus + perkBonus));
}

function updateOrgSeats(state: GameState, seats: readonly RoleSeatState[]): GameState {
  const activeIdx = state.v9.endless.activeSquadIndex;
  const squads = state.v9.endless.squads.map((sq, idx) =>
    idx === activeIdx ? { ...sq, seats } : sq,
  );
  return {
    ...state,
    v9: {
      ...state.v9,
      org: { ...state.v9.org, seats },
      endless: { ...state.v9.endless, squads },
    },
  };
}

/** Syncs Era 2 (2 seats) / Era 3 (5..8 seats) availability & default tier assignments cleanly. */
export function syncOrgSeatsForAct(state: GameState): GameState {
  if (state.clock.act < 2) return state;
  const owned = getOwnedModelTiers(state);
  const topTier = owned[0] ?? "starter";
  const secondTier = owned.find((t) => t !== topTier && t !== "starter") ?? topTier;

  if (state.clock.act === 2) {
    const seats =
      state.v9.org.seats.length === 2
        ? state.v9.org.seats.map((seat) =>
            seat.tier !== null
              ? seat
              : { ...seat, tier: seat.role === "coder" ? topTier : secondTier },
          )
        : createDefaultEra2Seats(topTier, secondTier);
    return updateOrgSeats(state, seats);
  }

  const extraUnlocked = Math.max(0, Math.trunc(sumUpgradeEffect(state, "extra_org_seat")));
  const enabledCount = Math.min(MAX_ERA3_SEATS, BASE_ERA3_ENABLED_SEATS + extraUnlocked);
  const baseSeats =
    state.v9.org.seats.length >= MAX_ERA3_SEATS
      ? state.v9.org.seats
      : createDefaultEra3Seats(topTier, secondTier);
  const synced = baseSeats.map((seat, idx) => ({ ...seat, enabled: idx < enabledCount }));
  return updateOrgSeats(state, synced);
}

/** Assigns an owned Teraflop tier (or null) and optional role to an unlocked Org/Foreman seat. */
export function assignRoleSeat(
  state: GameState,
  seatId: string,
  tier: ModelTierRole | null,
  role?: AgentRoleId,
): StepResult {
  if (state.clock.act < 2) return reject(state, "AssignRoleSeat", "locked");
  const synced = syncOrgSeatsForAct(state);
  const target = synced.v9.org.seats.find((seat) => seat.seatId === seatId);
  if (target === undefined) return reject(state, "AssignRoleSeat", "not_found");
  if (!target.enabled) return reject(state, "AssignRoleSeat", "locked");
  if (tier !== null && !getOwnedModelTiers(synced).includes(tier)) {
    return reject(state, "AssignRoleSeat", "locked");
  }
  const nextRole = synced.clock.act >= 3 && role !== undefined ? role : target.role;
  const nextSeats = synced.v9.org.seats.map((seat) =>
    seat.seatId === seatId ? { ...seat, tier, role: nextRole } : seat,
  );
  return {
    state: updateOrgSeats(synced, nextSeats),
    events: [{ type: "RoleSeatAssigned", seatId, role: nextRole, tier }],
  };
}
