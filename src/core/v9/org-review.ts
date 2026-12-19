import type { ModelTierRole } from "../content/schemas";
import { V6_TUNING } from "../content/v6/tuning-v6";
import { getPlaybookDef } from "../content/v9/playbooks";
import { getTierRoleProfile } from "../content/v9/tier-profiles";
import type { EditorHunk } from "../domain-types";
import { hasBlockingMinigame } from "../editor/merge-conflict";
import { acceptHunk } from "../editor/prompt";
import type { DomainEvent } from "../events";
import { effectiveReviewXp } from "../formulas";
import { autoScanCleanBountyDollars } from "../formulas-v1";
import { getTicketDef } from "../progression/tickets";
import { finalizeReviewedHunk, fixHunkLine } from "../review/review-finalize";
import { drawFrom } from "../rng";
import type { GameState } from "../state";
import type { PlaybookId } from "../state-v9";
import type { StepResult } from "../step-result";
import { ratio } from "../units";
import {
  effectiveReviewerSeatCatchRate,
  getActiveSeatsByRole,
  sumPostmortemPerkEffect,
  syncOrgSeatsForAct,
} from "./agent-org";
import { maybeEscalateOrgHunk } from "./org-escalation-helper";
import { getHunkRiskTag } from "./risk-tags";
import { getPlaybookForTicket } from "./routing-escalations";

function resolveEffectivePlaybook(state: GameState, hunk: EditorHunk): PlaybookId {
  const ticket = getTicketDef(hunk.ticketId);
  const configured = getPlaybookForTicket(state, ticket);
  if (state.v6.riskPolicy === "careful" && configured === "ship_it") return "gatekeeper";
  return configured;
}

function finalizeFallibleCatch(state: GameState, hunk: EditorHunk): StepResult {
  const bug = hunk.bug;
  if (bug === null) return { state, events: [] };
  const xpGained = effectiveReviewXp(state, "skim");
  const fixed: EditorHunk = {
    ...hunk,
    lines: fixHunkLine(hunk.lines, bug.lineIndex),
    bug: null,
    status: "fixed",
    reviewedByPlayer: true,
    autoScannedBugFixed: true,
  };
  return finalizeReviewedHunk(state, fixed, {
    xpEarned: xpGained,
    caughtBugType: bug.bugType,
    events: [
      {
        type: "BugCaught",
        hunkId: hunk.id,
        bugType: bug.bugType,
        source: "skim",
        xpEarned: xpGained,
      },
    ],
    preserveLgtmStreak: true,
  });
}

function finalizeFallibleClean(state: GameState, hunk: EditorHunk): StepResult {
  const xpGained = effectiveReviewXp(state, "clean");
  const clean: EditorHunk = { ...hunk, status: "accepted", reviewedByPlayer: true };
  return finalizeReviewedHunk(state, clean, {
    xpEarned: xpGained,
    caughtBugType: null,
    events: [{ type: "ReviewCompletedClean", hunkId: hunk.id, xpEarned: xpGained }],
    preserveLgtmStreak: true,
    overrideBountyDollars: autoScanCleanBountyDollars(state),
  });
}

function evaluateCleanFallibleHunk(
  state: GameState,
  hunk: EditorHunk,
  tier: ModelTierRole,
  playbook: PlaybookId,
  secondTier: ModelTierRole | null,
  confPct: number,
): StepResult {
  const pbDef = getPlaybookDef(playbook);
  if (secondTier !== null && pbDef.escalatesOnDisagreement && pbDef.requiredReviewers >= 2) {
    const chance = ratio(getTierRoleProfile(tier).reviewerDisagreementChance * 0.4);
    const disagreeRoll = drawFrom(state.rng, "v9", (r) => r.nextChance(chance));
    const withRng: GameState = { ...state, rng: disagreeRoll.rngState };
    if (disagreeRoll.value) {
      const esc = maybeEscalateOrgHunk(
        withRng,
        hunk,
        "reviewer_disagreement",
        tier,
        Math.min(60, confPct),
        playbook,
      );
      if (esc !== null) return esc;
    }
    return finalizeFallibleClean(withRng, hunk);
  }
  return finalizeFallibleClean(state, hunk);
}

function evaluateTwoKeyBuggy(
  state: GameState,
  hunk: EditorHunk,
  tiers: readonly [ModelTierRole, ModelTierRole],
  playbook: PlaybookId,
  roll1Caught: boolean,
  catchRate: number,
  carefulBoost: number,
): StepResult {
  const pbDef = getPlaybookDef(playbook);
  const secondRate = ratio(
    Math.min(0.96, effectiveReviewerSeatCatchRate(state, tiers[1]) + carefulBoost),
  );
  const roll2 = drawFrom(state.rng, "v9", (r) => r.nextChance(secondRate));
  const current: GameState = { ...state, rng: roll2.rngState };
  if (pbDef.escalatesOnDisagreement && roll1Caught !== roll2.value) {
    const avgPct = Math.round(((catchRate + secondRate) / 2) * 100);
    const esc = maybeEscalateOrgHunk(
      current,
      hunk,
      "reviewer_disagreement",
      tiers[0],
      avgPct,
      playbook,
    );
    if (esc !== null) return esc;
  }
  return roll1Caught || roll2.value
    ? finalizeFallibleCatch(current, hunk)
    : acceptHunk(current, hunk.id);
}

function evaluateBuggyFallibleHunk(
  state: GameState,
  hunk: EditorHunk,
  tier: ModelTierRole,
  playbook: PlaybookId,
  secondTier: ModelTierRole | null,
): StepResult {
  const pbDef = getPlaybookDef(playbook);
  const boost = state.v6.riskPolicy === "careful" ? 0.08 : 0;
  const catchRate = ratio(Math.min(0.96, effectiveReviewerSeatCatchRate(state, tier) + boost));
  const conf = Math.min(1, catchRate + sumPostmortemPerkEffect(state, "playbook_confidence_boost"));
  const roll1 = drawFrom(state.rng, "v9", (r) => r.nextChance(catchRate));
  const next: GameState = { ...state, rng: roll1.rngState };
  if (secondTier !== null && pbDef.requiredReviewers >= 2) {
    return evaluateTwoKeyBuggy(
      next,
      hunk,
      [tier, secondTier],
      playbook,
      roll1.value,
      catchRate,
      boost,
    );
  }
  if (roll1.value) return finalizeFallibleCatch(next, hunk);
  if (conf < pbDef.escalatesBelowConfidence) {
    const esc = maybeEscalateOrgHunk(
      next,
      hunk,
      "low_confidence",
      tier,
      Math.round(conf * 100),
      playbook,
    );
    if (esc !== null) return esc;
  }
  return acceptHunk(next, hunk.id);
}

function maybeRollFanOutConflict(
  state: GameState,
  hunk: EditorHunk,
  tier: ModelTierRole,
  playbook: PlaybookId,
  confPct: number,
): { readonly state: GameState; readonly escalated: StepResult | null } {
  const pbDef = getPlaybookDef(playbook);
  const fanOutReduction = Math.min(
    0.8,
    sumPostmortemPerkEffect(state, "fanout_conflict_reduction"),
  );
  const conflictChance = ratio(
    (pbDef.mergeConflictChanceBonus + getTierRoleProfile(tier).coderConflictChance * 0.5) *
      (1 - fanOutReduction),
  );
  if (pbDef.parallelFanOutBonus <= 0 || conflictChance <= 0) {
    return { state, escalated: null };
  }
  const conflictRoll = drawFrom(state.rng, "v9", (r) => r.nextChance(conflictChance));
  const next: GameState = { ...state, rng: conflictRoll.rngState };
  if (!conflictRoll.value) return { state: next, escalated: null };
  return {
    state: next,
    escalated: maybeEscalateOrgHunk(next, hunk, "merge_conflict", tier, confPct, playbook),
  };
}

function evaluateFallibleReview(
  state: GameState,
  hunk: EditorHunk,
  tier: ModelTierRole,
  playbook: PlaybookId,
  secondTier: ModelTierRole | null,
): StepResult {
  const pbDef = getPlaybookDef(playbook);
  const confPct = Math.round(effectiveReviewerSeatCatchRate(state, tier) * 100);
  if (pbDef.escalatesRiskyToPlayer && getHunkRiskTag(hunk) === "risky") {
    const escalated = maybeEscalateOrgHunk(
      state,
      hunk,
      "gatekeeper_risky",
      tier,
      confPct,
      playbook,
    );
    if (escalated !== null) return escalated;
  }
  const fanOut = maybeRollFanOutConflict(state, hunk, tier, playbook, confPct);
  if (fanOut.escalated !== null) return fanOut.escalated;
  if (hunk.bug === null) {
    return evaluateCleanFallibleHunk(fanOut.state, hunk, tier, playbook, secondTier, confPct);
  }
  return evaluateBuggyFallibleHunk(fanOut.state, hunk, tier, playbook, secondTier);
}

function judgeOrgPendingHunk(
  state: GameState,
  hunk: EditorHunk,
  primaryTier: ModelTierRole | null,
  secondaryTier: ModelTierRole | null,
): StepResult {
  const playbook = resolveEffectivePlaybook(state, hunk);
  if (primaryTier === null) return acceptHunk(state, hunk.id);
  if (playbook === "ship_it") {
    if (hunk.riskTag === undefined && state.v6.riskPolicy === "balanced") {
      const share = V6_TUNING.riskPolicy.balanced.autoReviewShare;
      const roll = drawFrom(state.rng, "v9", (r) => r.nextChance(share));
      const withRng: GameState = { ...state, rng: roll.rngState };
      return roll.value
        ? evaluateFallibleReview(withRng, hunk, primaryTier, "two_key", secondaryTier)
        : acceptHunk(withRng, hunk.id);
    }
    return acceptHunk(state, hunk.id);
  }
  return evaluateFallibleReview(state, hunk, primaryTier, playbook, secondaryTier);
}

/**
 * Evaluates pending Era 3 hunks through configured Playbooks and fallible Reviewer seats,
 * replacing the 100%-oracle `autoReviewPendingHunk` while respecting queued escalations.
 */
export function tickEra3OrgReview(state: GameState): StepResult {
  if (state.clock.act < 3) return { state, events: [] };
  if (
    hasBlockingMinigame(state) ||
    state.v6.rewrite !== null ||
    state.v6.autopilot.phase === "running" ||
    state.upgrades.toggles.yoloMode
  ) {
    return { state, events: [] };
  }

  const synced = syncOrgSeatsForAct(state);
  const reviewerSeats = getActiveSeatsByRole(synced, "reviewer");
  const primaryTier = reviewerSeats[0]?.tier ?? null;
  const secondaryTier = reviewerSeats[1]?.tier ?? null;

  const escalatedHunkIds = new Set(
    synced.v9.org.escalations.map((item) => item.hunkId).filter((id): id is string => id !== null),
  );
  const pendingIds = synced.editor.hunks
    .filter((h) => h.status === "pending" && !escalatedHunkIds.has(h.id))
    .map((h) => h.id);
  if (pendingIds.length === 0) return { state: synced, events: [] };

  let current = synced;
  const events: DomainEvent[] = [];
  for (const hunkId of pendingIds) {
    const hunk = current.editor.hunks.find((h) => h.id === hunkId && h.status === "pending");
    if (hunk === undefined) continue;
    const evaluated = judgeOrgPendingHunk(current, hunk, primaryTier, secondaryTier);
    current = evaluated.state;
    events.push(...evaluated.events);
  }
  return { state: current, events };
}
