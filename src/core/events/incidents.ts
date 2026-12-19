import { ACT23_TUNING } from "../content/act23/tuning-act23";
import { BUG_TYPES } from "../content/bugs";
import { EVENTS_TUNING } from "../content/events";
import type {
  IncidentLogLine,
  IncidentResolution,
  IncidentState,
  IncidentTier,
} from "../domain-types";
import { syncDerivedEconomy } from "../economy/income";
import { checkMilestones } from "../economy/milestones";
import type { DomainEvent } from "../events";
import { effectiveIncidentLessons, resolveMttrTier } from "../formulas";
import {
  effectiveIncidentMttrSec,
  effectiveIncidentUserLossPct,
  effectiveTriageRequiredMatches,
} from "../formulas-v1";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { allocateEntityId, mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addLessons, addSeconds, addXp, seconds, users } from "../units";
import {
  applyResolutionSideEffect,
  buildTriageLogLines,
  resolveIncidentTarget,
} from "./incident-helpers";
import type { IncidentTarget } from "./incident-helpers";

function buildIncidentEntity(
  id: string,
  target: IncidentTarget,
  startedAtSec: GameState["clock"]["elapsedSec"],
  logLines: readonly IncidentLogLine[],
  requiredMatches: number,
): IncidentState {
  return {
    kind: "incident",
    id,
    bugId: target.bugId,
    ticketId: target.ticketId,
    bugType: target.bugType,
    severity: target.severity,
    errorCode: BUG_TYPES[target.bugType].errorCode,
    startedAtSec,
    elapsedSec: seconds(0),
    logLines,
    matchedCount: 0,
    requiredMatches,
    phase: "triage",
  };
}

/** Minimum cooldown between incidents; Act 3 uses a calmer base so YOLO stays >= 75s. */
export function effectiveIncidentCooldownSec(state: GameState): number {
  const base =
    state.clock.act >= 3
      ? ACT23_TUNING.yolo.act3BaseIncidentCooldownSec
      : EVENTS_TUNING.incident.minCooldownSec;
  return state.upgrades.toggles.yoloMode ? base / ACT23_TUNING.yolo.incidentCooldownDivisor : base;
}

/** Spawns an active incident triage minigame (scripted or from an escaped latent bug). */
export function spawnIncident(
  state: GameState,
  bugId: string | undefined,
  scripted: boolean,
): StepResult {
  const alloc = allocateEntityId(state, "inc");
  const target = resolveIncidentTarget(alloc.state, bugId, scripted);
  const bugDef = BUG_TYPES[target.bugType];
  const logBuild = buildTriageLogLines(alloc.state.rng, target.bugType);
  const incident = buildIncidentEntity(
    alloc.id,
    target,
    alloc.state.clock.elapsedSec,
    logBuild.lines,
    effectiveTriageRequiredMatches(alloc.state),
  );
  const next: GameState = {
    ...alloc.state,
    rng: logBuild.rngState,
    events: {
      ...alloc.state.events,
      activeEvent: incident,
      pendingWarning: null,
      lastIncidentAtSec: alloc.state.clock.elapsedSec,
    },
  };
  const event: DomainEvent = {
    type: "IncidentTriggered",
    incidentId: incident.id,
    bugType: incident.bugType,
    severity: incident.severity,
    errorCode: incident.errorCode,
  };
  const sq = triggerSquawk(
    next,
    { kind: "incident_start", scripted, bugType: incident.bugType },
    { errorCode: bugDef.errorCode, summary: bugDef.incidentSummary },
  );
  return mergeResult([event], sq);
}

/** Marks a log line tapped during triage; wrong decoy taps add wrongTriageTapPenaltySec to MTTR. */
export function incidentTapLogLine(state: GameState, lineIndex: number): StepResult {
  const active = state.events.activeEvent;
  if (active?.kind !== "incident") return reject(state, "IncidentTapLogLine", "invalid_state");
  if (active.phase !== "triage") return reject(state, "IncidentTapLogLine", "invalid_stage");
  const target = active.logLines[lineIndex];
  if (!Number.isInteger(lineIndex) || target === undefined) {
    return reject(state, "IncidentTapLogLine", "not_found");
  }
  if (target.tapped) return { state, events: [] };

  const updatedLines = active.logLines.map((line, idx) =>
    idx === lineIndex ? { ...line, tapped: true } : line,
  );
  if (!target.isRootCause) {
    const penalized: IncidentState = {
      ...active,
      logLines: updatedLines,
      elapsedSec: addSeconds(active.elapsedSec, EVENTS_TUNING.incident.wrongTriageTapPenaltySec),
    };
    return { state: { ...state, events: { ...state.events, activeEvent: penalized } }, events: [] };
  }

  const matchedCount = active.matchedCount + 1;
  const phase = matchedCount >= active.requiredMatches ? "choose_resolution" : "triage";
  const nextIncident: IncidentState = { ...active, logLines: updatedLines, matchedCount, phase };
  return {
    state: { ...state, events: { ...state.events, activeEvent: nextIncident } },
    events: [],
  };
}

function nextBestMttr(
  prev: GameState["stats"]["bestMttrSec"],
  elapsed: IncidentState["elapsedSec"],
): GameState["stats"]["bestMttrSec"] {
  return prev === null ? elapsed : seconds(Math.min(prev, elapsed));
}

function buildResolvedIncidentState(
  afterEffect: GameState,
  incident: IncidentState,
  tier: IncidentTier,
  lessonsEarned: GameState["currencies"]["lessons"],
  xpEarned: GameState["currencies"]["xp"],
  usersLost: number,
): GameState {
  const tiers = afterEffect.stats.achievedIncidentTiers.includes(tier)
    ? afterEffect.stats.achievedIncidentTiers
    : [...afterEffect.stats.achievedIncidentTiers, tier];
  const rotatedKey = incident.bugType === "hardcoded_secret" ? 1 : 0;
  return syncDerivedEconomy({
    ...afterEffect,
    currencies: {
      ...afterEffect.currencies,
      lessons: addLessons(afterEffect.currencies.lessons, lessonsEarned),
      xp: addXp(afterEffect.currencies.xp, xpEarned),
    },
    product: {
      ...afterEffect.product,
      users: users(Math.max(0, afterEffect.product.users - usersLost)),
    },
    events: {
      ...afterEffect.events,
      activeEvent: null,
      lastIncidentAtSec: afterEffect.clock.elapsedSec,
    },
    stats: {
      ...afterEffect.stats,
      incidentsSurvived: afterEffect.stats.incidentsSurvived + 1,
      achievedIncidentTiers: tiers,
      leakedKeysRotated: afterEffect.stats.leakedKeysRotated + rotatedKey,
      bestMttrSec: nextBestMttr(afterEffect.stats.bestMttrSec, incident.elapsedSec),
      lifetimeXp: addXp(afterEffect.stats.lifetimeXp, xpEarned),
    },
  });
}

/** Resolves a triaged incident via rollback or hotfix, paying MTTR Lessons + XP and reducing churn. */
export function incidentChooseResolution(
  state: GameState,
  resolution: IncidentResolution,
): StepResult {
  const active = state.events.activeEvent;
  if (active?.kind !== "incident")
    return reject(state, "IncidentChooseResolution", "invalid_state");
  if (active.phase !== "choose_resolution") {
    return reject(state, "IncidentChooseResolution", "invalid_stage");
  }

  const tierDef = resolveMttrTier(effectiveIncidentMttrSec(state, active.elapsedSec));
  const lessonsEarned = effectiveIncidentLessons(state, tierDef);
  const lossPct = effectiveIncidentUserLossPct(state, active.severity, tierDef.userLossMultiplier);
  const afterEffect = applyResolutionSideEffect(state, active, resolution);
  const resolvedState = buildResolvedIncidentState(
    afterEffect,
    active,
    tierDef.tier,
    lessonsEarned,
    tierDef.xpReward,
    Math.floor(state.product.users * lossPct),
  );
  const event: DomainEvent = {
    type: "IncidentResolved",
    incidentId: active.id,
    resolution,
    tier: tierDef.tier,
    lessonsEarned,
    xpEarned: tierDef.xpReward,
  };
  const sq = triggerSquawk(
    resolvedState,
    { kind: "incident_resolved", tier: tierDef.tier },
    { mttrSec: Math.round(active.elapsedSec), tier: tierDef.tier, lessons: lessonsEarned },
  );
  const afterSq = mergeResult([event], sq);
  return mergeResult(afterSq.events, checkMilestones(afterSq.state));
}
