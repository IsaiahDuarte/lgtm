import { BUG_TYPES } from "../content/bugs";
import { EVENTS_TUNING } from "../content/events";
import type {
  BugSeverity,
  BugType,
  IncidentLogKind,
  IncidentLogLine,
  IncidentResolution,
  IncidentState,
  LatentBug,
  TicketId,
} from "../domain-types";
import { getFirstAct1StoryTicket } from "../progression/tickets";
import { drawFrom } from "../rng";
import type { RngState } from "../rng";
import type { GameState } from "../state";
import { allocateEntityId } from "../step-result";
import { addSeconds } from "../units";

/** Resolved incident target metadata derived from a latent bug or scripted Act 1 beat. */
export interface IncidentTarget {
  readonly bugId: string;
  readonly ticketId: TicketId;
  readonly bugType: BugType;
  readonly severity: BugSeverity;
}

function shuffleDeterministically<T>(
  rngState: RngState,
  items: readonly T[],
): { readonly shuffled: readonly T[]; readonly rngState: RngState } {
  const result = [...items];
  let currentRng = rngState;
  for (let i = result.length - 1; i > 0; i -= 1) {
    const draw = drawFrom(currentRng, "incidents", (rng) => rng.nextInt(0, i));
    currentRng = draw.rngState;
    const j = draw.value;
    const atI = result[i];
    const atJ = result[j];
    if (atI !== undefined && atJ !== undefined) {
      result[i] = atJ;
      result[j] = atI;
    }
  }
  return { shuffled: result, rngState: currentRng };
}

const MAX_INCIDENT_SUMMARY_CHARS = 60;

/** Classifies a raw log line into a mobile-legible severity/stack kind and <=60 char summary. */
export function classifyIncidentLogLine(text: string): {
  readonly kind: IncidentLogKind;
  readonly summary: string;
} {
  const trimmed = text.trim();
  let kind: IncidentLogKind = "info";
  if (/^(ERROR|FATAL|ALERT)\b/i.test(trimmed)) kind = "error";
  else if (/^WARN\b/i.test(trimmed)) kind = "warn";
  else if (/^(STACK|at\s)/i.test(trimmed)) kind = "stack";

  const stripped = trimmed.replace(/^(ERROR|FATAL|ALERT|WARN|INFO|DEBUG|STACK)\s+/i, "");
  const summary =
    stripped.length <= MAX_INCIDENT_SUMMARY_CHARS
      ? stripped
      : `${stripped.slice(0, MAX_INCIDENT_SUMMARY_CHARS - 1).trimEnd()}…`;
  return { kind, summary };
}

/** Builds deterministically shuffled triage logs mixing root-cause lines with decoys. */
export function buildTriageLogLines(
  rngState: RngState,
  bugType: BugType,
): { readonly lines: readonly IncidentLogLine[]; readonly rngState: RngState } {
  const required = EVENTS_TUNING.incident.triageRequiredMatches;
  const total = EVENTS_TUNING.incident.triageTotalLines;
  const bugLines = BUG_TYPES[bugType].incidentLogLines;
  const decoys = EVENTS_TUNING.incident.decoyLogLines;

  const raw: { readonly text: string; readonly isRootCause: boolean }[] = [];
  for (let i = 0; i < required; i += 1) {
    const line = bugLines[i % bugLines.length];
    if (line !== undefined) raw.push({ text: line, isRootCause: true });
  }
  const decoyCount = Math.max(0, total - raw.length);
  for (let i = 0; i < decoyCount; i += 1) {
    const line = decoys[i % decoys.length];
    if (line !== undefined) raw.push({ text: line, isRootCause: false });
  }

  const mixed = shuffleDeterministically(rngState, raw);
  const lines: readonly IncidentLogLine[] = mixed.shuffled.map((entry, index) => {
    const meta = classifyIncidentLogLine(entry.text);
    return {
      index,
      text: entry.text,
      kind: meta.kind,
      summary: meta.summary,
      isRootCause: entry.isRootCause,
      tapped: false,
    };
  });
  return { lines, rngState: mixed.rngState };
}

/** Resolves the target bug, severity, and owning ticketId for a spawned incident. */
export function resolveIncidentTarget(
  state: GameState,
  bugId: string | undefined,
  scripted: boolean,
): IncidentTarget {
  if (!scripted && bugId !== undefined) {
    const found = state.prod.latentBugs.find((bug) => bug.id === bugId);
    if (found !== undefined) {
      return {
        bugId: found.id,
        ticketId: found.ticketId,
        bugType: found.bugType,
        severity: found.severity,
      };
    }
  }
  const bugType = EVENTS_TUNING.scriptedFirstIncident.bugType;
  const fallbackTicket =
    state.sprint.shippedTicketIds[state.sprint.shippedTicketIds.length - 1] ??
    state.sprint.activeTicketId ??
    getFirstAct1StoryTicket().id;
  return {
    bugId: bugId ?? "scripted-stub-bug",
    ticketId: fallbackTicket,
    bugType,
    severity: BUG_TYPES[bugType].severity,
  };
}

function applyRollbackEffect(
  state: GameState,
  incident: IncidentState,
  remainingBugs: readonly LatentBug[],
): GameState {
  const rolledBack = [
    ...state.prod.rolledBack,
    {
      ticketId: incident.ticketId,
      untilSec: addSeconds(state.clock.elapsedSec, EVENTS_TUNING.incident.rollbackDurationSec),
    },
  ];
  return { ...state, prod: { ...state.prod, latentBugs: remainingBugs, rolledBack } };
}

function applyHotfixEffect(
  state: GameState,
  incident: IncidentState,
  remainingBugs: readonly LatentBug[],
): GameState {
  const hotfixRoll = drawFrom(state.rng, "incidents", (rng) =>
    rng.nextChance(EVENTS_TUNING.incident.hotfixNewBugChance),
  );
  const next: GameState = {
    ...state,
    rng: hotfixRoll.rngState,
    prod: { ...state.prod, latentBugs: remainingBugs },
  };
  if (!hotfixRoll.value) return next;

  const bugAlloc = allocateEntityId(next, "bug");
  const newBugType = EVENTS_TUNING.incident.hotfixNewBugType;
  const newBug: LatentBug = {
    id: bugAlloc.id,
    bugType: newBugType,
    severity: BUG_TYPES[newBugType].severity,
    ticketId: incident.ticketId,
    introducedAtSec: bugAlloc.state.clock.elapsedSec,
  };
  return {
    ...bugAlloc.state,
    prod: { ...bugAlloc.state.prod, latentBugs: [...bugAlloc.state.prod.latentBugs, newBug] },
  };
}

/** Applies rollback revenue pause or hotfix regression roll after incident resolution. */
export function applyResolutionSideEffect(
  state: GameState,
  incident: IncidentState,
  resolution: IncidentResolution,
): GameState {
  const remainingBugs = state.prod.latentBugs.filter((bug) => bug.id !== incident.bugId);
  return resolution === "rollback"
    ? applyRollbackEffect(state, incident, remainingBugs)
    : applyHotfixEffect(state, incident, remainingBugs);
}
