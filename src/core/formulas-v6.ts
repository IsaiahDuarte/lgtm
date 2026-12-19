import { getStickerDef } from "./content/v6/stickers";
import type { StickerPassiveKind } from "./content/v6/stickers";
import { V6_TUNING } from "./content/v6/tuning-v6";
import type { GameState } from "./state";
import type { VibeOdds } from "./state-v6";
import { ratio } from "./units";
import type { Ratio } from "./units";

/** Live Vibe Check odds with both 0..1 ratios and rounded integer percentages summing to 100. */
export interface VibeOddsBreakdown extends VibeOdds {
  readonly winPct: number;
  readonly warnPct: number;
  readonly firePct: number;
}

/** Counts distinct owned Practice upgrades (level >= 1). */
export function countOwnedPractices(state: GameState): number {
  let count = 0;
  for (const level of Object.values(state.upgrades.practices)) {
    if (level !== undefined && level > 0) count += 1;
  }
  return count;
}

/** Sums capped passive bonuses from all owned V6 laptop stickers for a single stat kind. */
export function stickerBonus(state: GameState, kind: StickerPassiveKind): number {
  let total = 0;
  for (const id of state.v6.stickers.owned) {
    const def = getStickerDef(id);
    if (def?.passiveKind === kind) total += def.passiveAmount;
  }
  return Math.min(V6_TUNING.stickerCaps[kind], total);
}

/** Computes live Vibe Check probabilities shifted cleanly by owned Practices and stickers. */
export function vibeCheckOdds(state: GameState): VibeOddsBreakdown {
  const cfg = V6_TUNING.vibeCheck;
  const practiceShift = countOwnedPractices(state) * cfg.practiceShiftPerOwned;
  const stickerShift = stickerBonus(state, "vibeWinPp");
  const fire = Math.max(cfg.minFireOdds, cfg.baseFireOdds - practiceShift);
  const fireSaved = cfg.baseFireOdds - fire;
  const win = Math.min(cfg.maxWinOdds, cfg.baseWinOdds + fireSaved + stickerShift);
  const warn = Math.max(0.05, 1 - win - fire);
  const sum = win + warn + fire;
  const normWin = win / sum;
  const normWarn = warn / sum;
  const normFire = fire / sum;
  const winPct = Math.round(normWin * 100);
  const firePct = Math.round(normFire * 100);
  const warnPct = Math.max(0, 100 - winPct - firePct);
  return {
    win: ratio(normWin),
    warn: ratio(normWarn),
    fire: ratio(normFire),
    winPct,
    warnPct,
    firePct,
  };
}

/** Stream duration multiplier from the active Prompt Strategy Card (>1 slower, <1 faster). */
export function effectiveStanceStreamMult(state: GameState): number {
  const stance = state.v6.stance;
  if (stance === "standard") return 1;
  return V6_TUNING.stances[stance].streamDurationMult;
}

/** Bug chance multiplier from the active Prompt Strategy Card. */
export function effectiveStanceBugMult(state: GameState): number {
  const stance = state.v6.stance;
  if (stance === "standard") return 1;
  return V6_TUNING.stances[stance].bugChanceMult;
}

/** Token cost multiplier from the active Prompt Strategy Card (ULTRATHINK = 2x). */
export function effectiveStanceTokenMult(state: GameState): number {
  const stance = state.v6.stance;
  if (stance === "standard") return 1;
  return V6_TUNING.stances[stance].tokenCostMult;
}

/** Bounty multiplier from the active Prompt Strategy Card (YOLO = 1.35x). */
export function effectiveStanceBountyMult(state: GameState): number {
  const stance = state.v6.stance;
  if (stance === "standard") return 1;
  return V6_TUNING.stances[stance].bountyMult;
}

/** Extra hunk credit granted per accept by ULTRATHINK stance (+1). */
export function effectiveStanceHunkCreditBonus(state: GameState): number {
  const stance = state.v6.stance;
  if (stance === "standard") return 0;
  return V6_TUNING.stances[stance].hunkCreditBonus;
}

/** Extra crit probability granted by ULTRATHINK stance (+8%). */
export function effectiveStanceCritBonus(state: GameState): number {
  const stance = state.v6.stance;
  if (stance === "standard") return 0;
  return V6_TUNING.stances[stance].critChanceBonus;
}

/** Tech debt accrued per hunk accept under the active stance (YOLO = +0.3%). */
export function effectiveStanceDebtPerAccept(state: GameState): Ratio {
  const stance = state.v6.stance;
  if (stance === "standard") return ratio(0);
  return V6_TUNING.stances[stance].debtPerAccept;
}

/** Permanent throughput multiplier earned from successful Rewrites (1.5^stacks, capped). */
export function effectiveRewriteThroughputMultiplier(state: GameState): number {
  const stacks = Math.min(V6_TUNING.techDebt.rewriteMaxStacks, state.v6.debt.rewriteStacks);
  return V6_TUNING.techDebt.rewriteStackThroughputMult ** stacks;
}

/** Net stream speed multiplier from Tech Debt tax and permanent Rewrite stacks. */
export function effectiveDebtSpeedMultiplier(state: GameState): number {
  const tax = 1 - V6_TUNING.techDebt.maxSpeedTax * state.v6.debt.level01;
  return Math.max(0.5, tax) * effectiveRewriteThroughputMultiplier(state);
}

/** Stream speed multiplier from active Merge Lord buff (2x while active). */
export function effectiveMergeLordSpeedMult(state: GameState): number {
  return state.v6.quirks.mergeLordRemainingSec > 0 ? V6_TUNING.quirks.mergeLordSpeedMult : 1;
}

/** Cash multiplier from active Merge Lord buff (2x while active). */
export function effectiveMergeLordCashMult(state: GameState): number {
  return state.v6.quirks.mergeLordRemainingSec > 0 ? V6_TUNING.quirks.mergeLordCashMult : 1;
}

/** Returns true when 60s Autopilot is running and NOT paused by a blocking takeover. */
export function isAutopilotActivelyRunning(state: GameState): boolean {
  if (state.v6.autopilot.phase !== "running") return false;
  return (
    state.v6.rewrite === null &&
    state.boss === null &&
    state.mergeConflict === null &&
    state.events.activeEvent?.kind !== "incident"
  );
}

/** Stream speed multiplier from active 60s Autopilot beat (1.5x while unpaused). */
export function effectiveAutopilotSpeedMult(state: GameState): number {
  return isAutopilotActivelyRunning(state) ? V6_TUNING.autopilot.streamSpeedMult : 1;
}

/** Cash multiplier from active 60s Autopilot beat (2x while unpaused). */
export function effectiveAutopilotCashMult(state: GameState): number {
  return isAutopilotActivelyRunning(state) ? V6_TUNING.autopilot.cashMult : 1;
}

/** Act 3 Swarm lane speed multiplier from Risk Policy (`careful` / `balanced` / `yolo`). */
export function effectiveRiskPolicySpeedMult(state: GameState): number {
  if (state.clock.act < V6_TUNING.riskPolicy.unlockAct) return 1;
  return V6_TUNING.riskPolicy[state.v6.riskPolicy].speedMult;
}

/** Combined V6 stream speed multiplier (>1 faster, <1 slower; exactly 1.0 in default Act 1). */
export function effectiveV6SpeedMultiplier(state: GameState): number {
  const stickerMult = 1 + stickerBonus(state, "speedPct");
  const raw =
    (effectiveDebtSpeedMultiplier(state) *
      effectiveMergeLordSpeedMult(state) *
      effectiveAutopilotSpeedMult(state) *
      effectiveRiskPolicySpeedMult(state) *
      stickerMult) /
    effectiveStanceStreamMult(state);
  return Math.max(0.35, raw);
}

/** Combined V6 cash bounty multiplier (stance * Merge Lord * Autopilot * stickers). */
export function effectiveV6CashMultiplier(state: GameState): number {
  return (
    effectiveStanceBountyMult(state) *
    effectiveMergeLordCashMult(state) *
    effectiveAutopilotCashMult(state) *
    (1 + stickerBonus(state, "cashPct"))
  );
}

/** Effective crit chance incorporating stance bonus and collectible laptop stickers. */
export function effectiveV6CritChance(state: GameState, baseChance: Ratio): Ratio {
  const total = baseChance + effectiveStanceCritBonus(state) + stickerBonus(state, "critPp");
  return ratio(Math.min(1, Math.max(0, total)));
}

/** Effective One-Shot chance incorporating collectible laptop stickers. */
export function effectiveV6OneShotChance(state: GameState, baseChance: Ratio): Ratio {
  return ratio(Math.min(1, Math.max(0, baseChance + stickerBonus(state, "oneShotPp"))));
}

/** Effective user inflow multiplier on ship from active Front Page surge + stickers. */
export function effectiveSurgeUsersMultiplier(state: GameState): number {
  const stickerMult = 1 + stickerBonus(state, "usersPerShipPct");
  const active = state.v6.surge.active;
  if (active?.kind !== "front_page") return stickerMult;
  const share = V6_TUNING.surges.frontPageAutoscaleShares[active.autoscaleLevel];
  return Math.max(1, V6_TUNING.surges.frontPageUserMult * share) * stickerMult;
}

/** Effective incident user-loss multiplier after Survived rm -rf sticker reduction. */
export function effectiveV6IncidentLossMult(state: GameState): number {
  return Math.max(0, 1 - stickerBonus(state, "incidentLossPct"));
}

/** Effective XP multiplier from collectible laptop stickers. */
export function effectiveV6XpMultiplier(state: GameState): number {
  return 1 + stickerBonus(state, "xpPct");
}

/** Returns true when a V6 blocking takeover ("The Rewrite") is currently active. */
export function hasActiveV6Takeover(state: GameState): boolean {
  return state.v6.rewrite !== null;
}
