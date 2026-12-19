import type { ModelTierRole } from "../content/schemas";
import { getTierRoleProfile } from "../content/v9/agent-roles";
import type { EditorHunk, HunkHandoffMeta } from "../domain-types";
import type { DomainEvent } from "../events";
import { incidentChooseResolution } from "../events/incidents";
import { drawFrom } from "../rng";
import type { GameState } from "../state";
import type { StepResult } from "../step-result";
import { ratio } from "../units";
import type { Ratio } from "../units";
import {
  effectiveReviewerSeatCatchRate,
  getActiveSeatsByRole,
  sumPostmortemPerkEffect,
  syncOrgSeatsForAct,
} from "./agent-org";

const CLEAN_FALSE_FLAG_CHANCE = ratio(0.06);
const BASE_FIXER_MTTR_SEC = 10;
const ENDLESS_FIXER_MTTR_SEC = 24;

function buildBuggyForemanHandoff(
  rngState: GameState["rng"],
  hunk: EditorHunk,
  reviewerTier: ModelTierRole,
  catchRate: Ratio,
): { readonly rngState: GameState["rng"]; readonly handoff: HunkHandoffMeta } {
  const roll = drawFrom(rngState, "v9", (r) => r.nextChance(catchRate));
  const bugLabel = hunk.bug?.bugType.replaceAll("_", " ") ?? "bug";
  if (roll.value) {
    return {
      rngState: roll.rngState,
      handoff: {
        reviewedByTier: reviewerTier,
        handoffState: "flagged",
        confidence: ratio(Math.min(0.95, catchRate + 0.08)),
        reviewerNote: `Flagged potential ${bugLabel}`,
      },
    };
  }
  return {
    rngState: roll.rngState,
    handoff: {
      reviewedByTier: reviewerTier,
      handoffState: "approved",
      confidence: ratio(Math.max(0.42, catchRate - 0.12)),
      reviewerNote: getTierRoleProfile(reviewerTier).reviewerSycophantLines[0] ?? "LGTM",
    },
  };
}

function buildCleanForemanHandoff(
  rngState: GameState["rng"],
  reviewerTier: ModelTierRole,
  catchRate: Ratio,
): { readonly rngState: GameState["rng"]; readonly handoff: HunkHandoffMeta } {
  const falseFlag = drawFrom(rngState, "v9", (r) => r.nextChance(CLEAN_FALSE_FLAG_CHANCE));
  if (falseFlag.value) {
    return {
      rngState: falseFlag.rngState,
      handoff: {
        reviewedByTier: reviewerTier,
        handoffState: "flagged",
        confidence: ratio(0.54),
        reviewerNote: getTierRoleProfile(reviewerTier).reviewerFlagLines[0] ?? "Double-check diff",
      },
    };
  }
  return {
    rngState: falseFlag.rngState,
    handoff: {
      reviewedByTier: reviewerTier,
      handoffState: "approved",
      confidence: ratio(Math.min(0.96, catchRate + 0.1)),
      reviewerNote: getTierRoleProfile(reviewerTier).reviewerSycophantLines[0] ?? "LGTM",
    },
  };
}

function evaluateForemanHandoff(
  state: GameState,
  hunk: EditorHunk,
  reviewerTier: ModelTierRole,
): { readonly state: GameState; readonly hunk: EditorHunk; readonly event: DomainEvent } {
  const catchRate = effectiveReviewerSeatCatchRate(state, reviewerTier);
  const built =
    hunk.bug !== null
      ? buildBuggyForemanHandoff(state.rng, hunk, reviewerTier, catchRate)
      : buildCleanForemanHandoff(state.rng, reviewerTier, catchRate);
  return {
    state: { ...state, rng: built.rngState },
    hunk: { ...hunk, handoff: built.handoff },
    event: {
      type: "HunkHandedOff",
      hunkId: hunk.id,
      reviewedByTier: reviewerTier,
      handoffState: built.handoff.handoffState,
      confidencePct: Math.round(built.handoff.confidence * 100),
    },
  };
}

/** Stamps Era 2 Foreman handoff metadata onto newly completed pending hunks using the Reviewer seat. */
export function stampForemanHandoffOnHunks(
  state: GameState,
  completedHunkIds: readonly string[],
): StepResult {
  if (state.clock.act !== 2 || completedHunkIds.length === 0) return { state, events: [] };
  const synced = syncOrgSeatsForAct(state);
  const reviewerSeat = getActiveSeatsByRole(synced, "reviewer")[0];
  if (reviewerSeat?.tier === null || reviewerSeat === undefined) {
    return { state: synced, events: [] };
  }
  let current = synced;
  const events: DomainEvent[] = [];
  for (const hunkId of completedHunkIds) {
    const hunk = current.editor.hunks.find((h) => h.id === hunkId);
    if (hunk?.status !== "pending" || hunk.handoff !== undefined) continue;
    const stamped = evaluateForemanHandoff(current, hunk, reviewerSeat.tier);
    current = {
      ...stamped.state,
      editor: {
        ...stamped.state.editor,
        hunks: stamped.state.editor.hunks.map((h) => (h.id === hunk.id ? stamped.hunk : h)),
      },
    };
    events.push(stamped.event);
  }
  return { state: current, events };
}

function resolveIncidentWithFixer(
  state: GameState,
  active: Extract<NonNullable<GameState["events"]["activeEvent"]>, { readonly kind: "incident" }>,
  fixerTier: ModelTierRole,
): StepResult {
  const ready: GameState = {
    ...state,
    events: { ...state.events, activeEvent: { ...active, phase: "choose_resolution" } },
  };
  const bugsBefore = ready.prod.latentBugs.length;
  const resolved = incidentChooseResolution(ready, fixerTier === "heavy" ? "rollback" : "hotfix");
  const injectedBug = resolved.state.prod.latentBugs.length > bugsBefore;
  const tracked: GameState = {
    ...resolved.state,
    v9: {
      ...resolved.state.v9,
      org: {
        ...resolved.state.v9.org,
        fixerIncidentsHandled: resolved.state.v9.org.fixerIncidentsHandled + 1,
      },
    },
  };
  return {
    state: tracked,
    events: [
      ...resolved.events,
      { type: "FixerHandledIncident", incidentId: active.id, fixerTier, injectedBug },
    ],
  };
}

function canFixerAutoHandleIncident(
  isEndless: boolean,
  severity: "minor" | "major" | "critical",
  fixerTier: ModelTierRole,
): boolean {
  if (severity === "critical") return false;
  if (!isEndless || severity === "minor") return true;
  return fixerTier === "heavy" || fixerTier === "flagship";
}

/**
 * Era 3 Fixer Seat hook: automatically handles routine (non-critical, non-secret) active incidents
 * with tier-based MTTR delay and new-bug risk, while leaving critical/security incidents to player.
 */
export function tickFixerSeatIncident(state: GameState): StepResult {
  if (state.clock.act < 3) return { state, events: [] };
  const active = state.events.activeEvent;
  if (active?.kind !== "incident" || active.bugType === "hardcoded_secret") {
    return { state, events: [] };
  }
  const fixerSeat = getActiveSeatsByRole(state, "fixer")[0];
  if (fixerSeat?.tier === null || fixerSeat === undefined) return { state, events: [] };
  const isEndless = state.ending?.endlessActive === true;
  if (!canFixerAutoHandleIncident(isEndless, active.severity, fixerSeat.tier)) {
    return { state, events: [] };
  }

  const profile = getTierRoleProfile(fixerSeat.tier);
  const mttrPerkMult = 1 + sumPostmortemPerkEffect(state, "fixer_mttr_pct");
  const baseSec = isEndless ? ENDLESS_FIXER_MTTR_SEC : BASE_FIXER_MTTR_SEC;
  if (active.elapsedSec < baseSec / (profile.fixerMttrMult * mttrPerkMult)) {
    return { state, events: [] };
  }
  return resolveIncidentWithFixer(state, active, fixerSeat.tier);
}
