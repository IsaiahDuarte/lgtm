import { V6_TUNING } from "../content/v6/tuning-v6";
import { acceptHunk } from "../editor/prompt";
import type { DomainEvent } from "../events";
import { effectiveReviewXp } from "../formulas";
import { autoScanCleanBountyDollars } from "../formulas-v1";
import { finalizeReviewedHunk, fixHunkLine } from "../review/review-finalize";
import { drawFrom } from "../rng";
import type { GameState } from "../state";
import type { RiskPolicy } from "../state-v6";
import { mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { applyTechDebtDelta } from "./tech-debt";

/** Returns true when Act 3 Swarm Risk Policy controls are unlocked. */
export function isRiskPolicyUnlocked(state: GameState): boolean {
  return state.clock.act >= V6_TUNING.riskPolicy.unlockAct;
}

/** Updates Act 3 Swarm Risk Policy (`careful` / `balanced` / `yolo`). */
export function setRiskPolicy(state: GameState, policy: RiskPolicy): StepResult {
  if (!isRiskPolicyUnlocked(state)) {
    return reject(state, "SetRiskPolicy", "v6_locked");
  }
  if (state.v6.riskPolicy === policy) return { state, events: [] };
  return {
    state: { ...state, v6: { ...state.v6, riskPolicy: policy } },
    events: [{ type: "RiskPolicyChanged", policy }],
  };
}

function hasTakeoverBlockingSwarm(state: GameState): boolean {
  return (
    state.boss !== null ||
    state.mergeConflict !== null ||
    state.v6.rewrite !== null ||
    state.events.activeEvent?.kind === "incident"
  );
}

/** Accepts all currently pending hunks in one YOLO Sweep (available in Act 2+ with YOLO Mode). */
export function yoloSweep(state: GameState): StepResult {
  if (state.clock.act < 2 || (state.upgrades.tools["yolo_mode_unlock"] ?? 0) <= 0) {
    return reject(state, "YoloSweep", "v6_locked");
  }
  if (hasTakeoverBlockingSwarm(state) || state.v6.autopilot.phase === "running") {
    return reject(state, "YoloSweep", "v6_busy");
  }
  const pendingIds = state.editor.hunks.filter((h) => h.status === "pending").map((h) => h.id);
  if (pendingIds.length === 0) return reject(state, "YoloSweep", "v6_invalid_target");

  let current = state;
  const events: DomainEvent[] = [];
  let count = 0;
  let bugsSlipped = 0;

  for (const hunkId of pendingIds) {
    const target = current.editor.hunks.find((h) => h.id === hunkId && h.status === "pending");
    if (target === undefined) continue;
    const accepted = acceptHunk(current, hunkId);
    current = accepted.state;
    events.push(...accepted.events);
    if (accepted.events.some((ev) => ev.type === "HunkAccepted")) {
      count += 1;
      if (target.bug !== null) bugsSlipped += 1;
    }
  }
  const debtRes = applyTechDebtDelta(current, count * V6_TUNING.techDebt.yoloSweepDeltaPerHunk);
  return {
    state: debtRes.state,
    events: [...events, ...debtRes.events, { type: "YoloSwept", count, bugsSlipped }],
  };
}

function autoReviewPendingHunk(state: GameState, hunkId: string): StepResult {
  const hunk = state.editor.hunks.find((h) => h.id === hunkId && h.status === "pending");
  if (hunk === undefined) return { state, events: [] };
  if (hunk.bug !== null) {
    const xpGained = effectiveReviewXp(state, "skim");
    const fixed = {
      ...hunk,
      lines: fixHunkLine(hunk.lines, hunk.bug.lineIndex),
      bug: null,
      status: "fixed" as const,
      reviewedByPlayer: true,
      autoScannedBugFixed: true,
    };
    return finalizeReviewedHunk(state, fixed, {
      xpEarned: xpGained,
      caughtBugType: hunk.bug.bugType,
      events: [
        {
          type: "BugCaught",
          hunkId: hunk.id,
          bugType: hunk.bug.bugType,
          source: "skim",
          xpEarned: xpGained,
        },
      ],
      preserveLgtmStreak: true,
    });
  }
  const xpGained = effectiveReviewXp(state, "clean");
  const clean = { ...hunk, status: "accepted" as const, reviewedByPlayer: true };
  return finalizeReviewedHunk(state, clean, {
    xpEarned: xpGained,
    caughtBugType: null,
    events: [{ type: "ReviewCompletedClean", hunkId: hunk.id, xpEarned: xpGained }],
    preserveLgtmStreak: true,
    overrideBountyDollars: autoScanCleanBountyDollars(state),
  });
}

function judgeHunkByRiskPolicy(state: GameState, policy: RiskPolicy, hunkId: string): StepResult {
  if (!state.editor.hunks.some((h) => h.id === hunkId && h.status === "pending")) {
    return { state, events: [] };
  }
  const share = V6_TUNING.riskPolicy[policy].autoReviewShare;
  if (share >= 1) return autoReviewPendingHunk(state, hunkId);
  if (share <= 0) return acceptHunk(state, hunkId);
  const roll = drawFrom(state.rng, "v6", (r) => r.nextChance(share));
  const withRng: GameState = { ...state, rng: roll.rngState };
  return roll.value ? autoReviewPendingHunk(withRng, hunkId) : acceptHunk(withRng, hunkId);
}

/**
 * Applies Act 3 Risk Policy (`careful` / `balanced` / `yolo`) to Swarm lanes' pending hunks
 * according to `V6_TUNING.riskPolicy[policy].autoReviewShare`, paused during takeovers/YOLO/Autopilot.
 */
export function tickRiskPolicySwarm(state: GameState): StepResult {
  if (!isRiskPolicyUnlocked(state) || state.swarmLaneCount < 2) return { state, events: [] };
  if (
    hasTakeoverBlockingSwarm(state) ||
    state.v6.autopilot.phase === "running" ||
    state.upgrades.toggles.yoloMode
  ) {
    return { state, events: [] };
  }
  const policy = state.v6.riskPolicy;
  const pendingIds = state.editor.hunks.filter((h) => h.status === "pending").map((h) => h.id);
  if (pendingIds.length === 0) return { state, events: [] };

  let current = state;
  const events: DomainEvent[] = [];
  let judged = 0;
  for (const hunkId of pendingIds) {
    const res = judgeHunkByRiskPolicy(current, policy, hunkId);
    if (res.events.some((ev) => ev.type === "HunkAccepted")) judged += 1;
    current = res.state;
    events.push(...res.events);
  }
  const debtDelta = judged * V6_TUNING.riskPolicy[policy].debtPerAccept;
  return mergeResult(events, applyTechDebtDelta(current, debtDelta));
}
