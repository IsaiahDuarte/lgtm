import { assertNever } from "./assert";
import type { BossEventDef } from "./content/act23/schemas-act23";
import { ACT23_TUNING } from "./content/act23/tuning-act23";
import { getModelCapabilities } from "./content/catalog";
import { BEAT_MAX, BEAT_MIN } from "./content/model-tiers";
import { DOPAMINE_TUNING } from "./content/dopamine-tuning";
import { CORE_TUNING, EVENTS_TUNING } from "./content/events";
import type { TicketDef } from "./content/schemas";
import type { BugSeverity } from "./domain-types";
import {
  activeModelDef,
  effectiveComboMultiplier,
  effectiveDollarsPerSec,
  effectiveHunkCodeValueMultiplier,
  effectiveResumeMultiplier,
  effectiveServerCapacity,
  effectiveSwarmLaneCount,
  hasUpgradeEffect,
  sumUpgradeEffect,
} from "./formulas";
import {
  effectiveSurgeUsersMultiplier,
  effectiveV6CashMultiplier,
  effectiveV6IncidentLossMult,
  effectiveV6XpMultiplier,
} from "./formulas-v6";
import { DAY_DURATION_SEC } from "./state";
import type { GameState } from "./state";
import { arr, dollars, ratio, seconds, tokens, users, xp } from "./units";
import type { Arr, Dollars, Ratio, Seconds, Tokens, Users, Xp } from "./units";

export {
  effectiveAutoPromptIntervalSec,
  effectiveHunkCreditExact,
  effectivePromptPower,
  effectiveSwarmLaneCount,
  effectiveTokensPerSec,
  hunkCreditForAccept,
} from "./formulas-dopamine";

const SECONDS_PER_MINUTE = 60;

/** Effective ship payout bundle scaled by Product skills and Friday Deploys. */
export interface EffectiveShipRewards {
  readonly usersGained: Users;
  readonly arrGained: Arr;
  readonly xpGained: Xp;
  readonly isFridayDeploy: boolean;
}

/** Returns true when the current in-game day falls on a Friday (dayIndex % 5 === 4). */
export function isGameFriday(state: GameState): boolean {
  const dayIndex = Math.floor(state.clock.elapsedSec / DAY_DURATION_SEC);
  return dayIndex % ACT23_TUNING.friday.dayCycleLength === ACT23_TUNING.friday.fridayDayIndex;
}

/** Effective max concurrent PRs in flight (1 base + Merge Queue upgrades). */
export function effectiveMaxInFlightPrs(state: GameState): number {
  return (
    CORE_TUNING.pipeline.initialMaxInFlightPrs +
    Math.trunc(sumUpgradeEffect(state, "merge_queue_slots"))
  );
}

/** Effective incident warning lead time including Page Warning Ops skill (+3s/lvl). */
export function effectiveIncidentWarningSec(state: GameState): Seconds {
  return seconds(EVENTS_TUNING.warningDurationSec + sumUpgradeEffect(state, "page_warning_sec"));
}

const MAX_INCIDENT_MTTR_SPEED_MULT = 1.8;
const ENDLESS_INCIDENT_MTTR_COMPLEXITY_MULT = 1.65;

/** Effective MTTR seconds evaluated against tier thresholds after Fast MTTR skill. */
export function effectiveIncidentMttrSec(state: GameState, rawElapsedSec: Seconds): Seconds {
  const speedMult = Math.min(
    MAX_INCIDENT_MTTR_SPEED_MULT,
    1 + sumUpgradeEffect(state, "incident_mttr_pct"),
  );
  const endlessComplexity =
    state.ending?.endlessActive === true ? ENDLESS_INCIDENT_MTTR_COMPLEXITY_MULT : 1;
  return seconds((rawElapsedSec * endlessComplexity) / speedMult);
}

/** Effective root-cause log lines required during incident triage after Runbooks skill. */
export function effectiveTriageRequiredMatches(state: GameState): number {
  const assist = Math.trunc(sumUpgradeEffect(state, "runbook_triage_assist"));
  return Math.max(
    ACT23_TUNING.skills.minTriageMatches,
    EVENTS_TUNING.incident.triageRequiredMatches -
      Math.min(ACT23_TUNING.skills.maxRunbookTriageReduction, assist),
  );
}

/** Effective user loss fraction during an incident after Retention Shield and Feature Flags. */
export function effectiveIncidentUserLossPct(
  state: GameState,
  severity: BugSeverity,
  tierUserLossMult: number,
): number {
  const base = EVENTS_TUNING.incident.userLossPctBySeverity[severity] * tierUserLossMult;
  const retention = Math.min(
    ACT23_TUNING.skills.maxChurnResistance,
    sumUpgradeEffect(state, "churn_resistance_pct"),
  );
  const flagsReduction = hasUpgradeEffect(state, "practice_feature_flags")
    ? sumUpgradeEffect(state, "practice_feature_flags")
    : 0;
  return Math.max(
    0,
    base * (1 - retention) * (1 - flagsReduction) * effectiveV6IncidentLossMult(state),
  );
}

/** Effective users, ARR, and XP awarded when shipping a ticket (Product skills, Friday, Resume Multiplier). */
export function effectiveShipRewards(state: GameState, ticket: TicketDef): EffectiveShipRewards {
  const isFridayDeploy = state.upgrades.toggles.fridayDeploys && isGameFriday(state);
  const fridayMult = isFridayDeploy ? ACT23_TUNING.friday.shipRewardMultiplier : 1;
  const usersMult =
    (1 + sumUpgradeEffect(state, "growth_per_feature_pct")) * effectiveSurgeUsersMultiplier(state);
  const arrMult =
    (1 + sumUpgradeEffect(state, "arr_per_user_pct")) * effectiveResumeMultiplier(state);
  const xpMult = fridayMult * effectiveV6XpMultiplier(state);
  return {
    usersGained: users(Math.round(ticket.baseUsersReward * usersMult * fridayMult)),
    arrGained: arr(Math.round(ticket.baseArrReward * arrMult * fridayMult)),
    xpGained: xp(Math.round(CORE_TUNING.review.ticketShipBaseXp * xpMult)),
    isFridayDeploy,
  };
}

/** Effective automated Review Bot bug catch probability (0..0.95). */
export function effectiveReviewBotCatchRate(state: GameState): Ratio {
  return ratio(
    Math.min(
      ACT23_TUNING.skills.maxReviewBotCatchRate,
      sumUpgradeEffect(state, "review_bot_catch_pct"),
    ),
  );
}

/** Effective passive XP per second generated by the Mentor Theo Delegation skill. */
export function effectiveMentorTheoXpPerSec(state: GameState): number {
  return sumUpgradeEffect(state, "mentor_theo_xp_rate") / SECONDS_PER_MINUTE;
}

/** Returns true when the player owns Perf Eye (unlocks catching N+1 queries during review). */
export function hasSeniorPerfReview(state: GameState): boolean {
  return hasUpgradeEffect(state, "senior_perf_review");
}

/**
 * Computes steady-state hunk throughput (hunks/sec) from active model stream speed,
 * Swarm lane count, token economy, and automation — explicitly excluding Flow/Golden bursts.
 */
export function computeSustainedHunksPerSec(state: GameState): number {
  const model = activeModelDef(state);
  const caps = getModelCapabilities(model.id);
  const speedMult = 1 + sumUpgradeEffect(state, "stream_speed_pct");
  const yoloMult = state.upgrades.toggles.yoloMode ? ACT23_TUNING.yolo.speedMultiplier : 1;
  const expectedStallSec = caps.overthinkStallSec * ACT23_TUNING.quirks.quill3StallChance;
  const clampedBeat = Math.min(
    BEAT_MAX,
    Math.max(BEAT_MIN, model.beatSec / (speedMult * yoloMult)),
  );
  const durationSec = Math.max(
    ACT23_TUNING.boss.minSustainedDurationSec,
    clampedBeat + expectedStallSec,
  );
  const lanes = effectiveSwarmLaneCount(state);
  const autoFactor =
    caps.autoPrompts || state.upgrades.toggles.yoloMode
      ? ACT23_TUNING.boss.automatedThroughputFactor
      : ACT23_TUNING.boss.manualThroughputFactor;
  return (lanes / durationSec) * autoFactor;
}

function measureSustainedBasis(state: GameState, boss: BossEventDef): number {
  const tuning = ACT23_TUNING.boss;
  const basis = boss.powerScaling.basis;
  switch (basis) {
    case "measured_hunks_per_sec": {
      const rate =
        state.stats.sustainedHunksPerSec > 0
          ? state.stats.sustainedHunksPerSec
          : Math.max(tuning.defaultSustainedHunksPerSec, computeSustainedHunksPerSec(state));
      return rate * boss.durationSec * tuning.hunksPowerWindowFactor;
    }
    case "measured_review_rate": {
      const reviewPerSec =
        state.stats.activeTimeSec > 0 && state.stats.hunksReviewed > 0
          ? state.stats.hunksReviewed / state.stats.activeTimeSec
          : tuning.defaultSustainedReviewRate;
      const reviewBasis = reviewPerSec * boss.durationSec * tuning.reviewPowerWindowFactor;
      if (boss.id !== "act1_big_migration") return reviewBasis;
      const sustainedWeight =
        activeModelDef(state).weight * (1 + sumUpgradeEffect(state, "stream_speed_pct"));
      const weightPower = sustainedWeight * Math.max(1, computeSustainedHunksPerSec(state)) * 4;
      return Math.max(reviewBasis, weightPower);
    }
    case "measured_mttr_sec": {
      const effectiveMttr = effectiveIncidentMttrSec(state, tuning.defaultSustainedMttrSec);
      return boss.stages * (tuning.defaultSustainedMttrSec / Math.max(1, effectiveMttr));
    }
    case "measured_server_capacity": {
      const capRatio = Math.max(
        tuning.capacityMinRatio,
        effectiveServerCapacity(state) / tuning.capacityScaleUnit,
      );
      return Math.log2(capRatio) * tuning.capacityLogMultiplier;
    }
    default:
      return assertNever(basis);
  }
}

/**
 * Computes an Act boss's action target from measured sustained player power (spec-v1.md §5).
 * Explicitly ignores manual Flow State and Golden Prompt burst multipliers (`excludeManualBursts: true`).
 */
export function computeBossTarget(state: GameState, boss: BossEventDef): number {
  const raw = Math.round(measureSustainedBasis(state, boss) * boss.powerScaling.targetMultiplier);
  return Math.max(boss.powerScaling.minTarget, Math.min(boss.powerScaling.maxTarget, raw));
}

/** Effective auto-scan skim duration after Speed Reading upgrades, floored at minSkimDurationSec. */
export function effectiveSkimDurationSec(state: GameState): Seconds {
  const speedMult = 1 + sumUpgradeEffect(state, "review_speed_pct");
  const raw = CORE_TUNING.review.baseSkimDurationSec / speedMult;
  return seconds(Math.max(CORE_TUNING.review.minSkimDurationSec, raw));
}

/** Effective token cost for AI Code Review (SkimHunk); 0 during active Golden Prompt. */
export function effectiveAiReviewTokenCost(state: GameState): Tokens {
  const active = state.events.activeEvent;
  if (active?.kind === "golden_prompt" && active.phase === "active") {
    return tokens(0);
  }
  return CORE_TUNING.review.aiReviewTokenCost;
}

/** Effective passive probability a completed streaming hunk is auto-scanned for bugs/XP (F3-A). */
export function effectiveAutoScanChance(state: GameState): Ratio {
  return ratio(
    Math.min(CORE_TUNING.review.maxAutoScanChance, sumUpgradeEffect(state, "auto_scan_chance")),
  );
}

/** Returns monotonic career XP for promotion gating (never drops when spending XP on upgrades). */
export function effectiveCareerXp(state: GameState): Xp {
  return xp(Math.max(state.stats.lifetimeXp, state.currencies.xp));
}

function baseBountyWithCombo(state: GameState): number {
  const eco = CORE_TUNING.economy;
  const baseScaled = effectiveDollarsPerSec(state) * eco.hunkAcceptIncomeSeconds;
  const base = Math.max(eco.hunkAcceptMinDollars, Math.round(baseScaled));
  return (
    base *
    eco.lgtmBountyMultiplier *
    effectiveHunkCodeValueMultiplier(state) *
    effectiveComboMultiplier(state) *
    effectiveV6CashMultiplier(state)
  );
}

/** Juicy Eagle Eye bug-catch cash bounty (2.5x LGTM base scaled by code size and combo). */
export function eagleEyeCatchBountyDollars(state: GameState): Dollars {
  const raw = baseBountyWithCombo(state) * DOPAMINE_TUNING.eagleEyeCashMultiplier;
  return dollars(Math.max(CORE_TUNING.economy.hunkAcceptMinDollars, Math.round(raw)));
}

/** Cash bounty awarded when Pair Agent (Auto-Scan) auto-approves a clean hunk. */
export function autoScanCleanBountyDollars(state: GameState): Dollars {
  const raw = baseBountyWithCombo(state) * DOPAMINE_TUNING.autoScanCleanCashMultiplier;
  return dollars(Math.max(CORE_TUNING.economy.hunkAcceptMinDollars, Math.round(raw)));
}

/** Base ship cash bonus before multiplying by a Clean Ship Jackpot tier (x2/x3/x5/x10). */
export function cleanShipJackpotBaseDollars(state: GameState): Dollars {
  const cfg = DOPAMINE_TUNING.shipJackpot;
  const scaled = Math.round(effectiveDollarsPerSec(state) * cfg.baseBonusIncomeSec);
  return dollars(Math.max(cfg.minBaseDollars, scaled));
}

/** x3 ticket cash bonus paid for shipping tickets during an active 60s Layoff Blitz. */
export function layoffBlitzBonusDollars(state: GameState): Dollars {
  const cfg = DOPAMINE_TUNING.layoffBlitz;
  const scaled = Math.round(effectiveDollarsPerSec(state) * cfg.ticketBonusIncomeSec);
  const base = Math.max(cfg.minTicketBonusDollars, scaled);
  return dollars(Math.round(base * cfg.cashMultiplier));
}
