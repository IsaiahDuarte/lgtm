import { V6_TUNING } from "../content/v6/tuning-v6";
import { acceptHunk } from "../editor/prompt";
import type { DomainEvent } from "../events";
import type { GameState } from "../state";
import type { RiskPolicy } from "../state-v6";
import { mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { tickEra3OrgReview } from "../v9/org-review";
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

/**
 * Applies Act 3 Org fallible Reviewer seats, Routing Playbooks, and Risk Policy (`careful` / `balanced` / `yolo`)
 * to pending hunks, replacing the legacy 100%-oracle auto-review while tracking policy tech debt.
 */
export function tickRiskPolicySwarm(state: GameState): StepResult {
  if (!isRiskPolicyUnlocked(state)) return { state, events: [] };
  if (
    hasTakeoverBlockingSwarm(state) ||
    state.v6.autopilot.phase === "running" ||
    state.upgrades.toggles.yoloMode
  ) {
    return { state, events: [] };
  }
  const policy = state.v6.riskPolicy;
  if (policy === "yolo" && state.swarmLaneCount >= 2) {
    const pendingIds = state.editor.hunks.filter((h) => h.status === "pending").map((h) => h.id);
    if (pendingIds.length === 0) return { state, events: [] };
    let current = state;
    const events: DomainEvent[] = [];
    let judged = 0;
    for (const hunkId of pendingIds) {
      if (!current.editor.hunks.some((h) => h.id === hunkId && h.status === "pending")) continue;
      const accepted = acceptHunk(current, hunkId);
      if (accepted.events.some((ev) => ev.type === "HunkAccepted")) judged += 1;
      current = accepted.state;
      events.push(...accepted.events);
    }
    return mergeResult(
      events,
      applyTechDebtDelta(current, judged * V6_TUNING.riskPolicy.yolo.debtPerAccept),
    );
  }

  const orgRes = tickEra3OrgReview(state);
  const acceptedCount = orgRes.events.filter((ev) => ev.type === "HunkAccepted").length;
  const debtDelta = acceptedCount * V6_TUNING.riskPolicy[policy].debtPerAccept;
  return mergeResult(orgRes.events, applyTechDebtDelta(orgRes.state, debtDelta));
}
