/**
 * Pure view-model helpers for the incident triage modal (spec-v1.md §6a). No DOM access, so the
 * copy, state glyphs and progress maths are unit-tested in node.
 */
import type {
  BugSeverity,
  IncidentLogLine,
  IncidentResolution,
  IncidentState,
} from "../core/domain-types";
import type { DomainEvent, IncidentTier } from "../core/events";
import type { GameState } from "../core/state";
import { formatCountdown, formatNumber } from "./format";

export type LogRowState = "idle" | "matched" | "wrong";

export interface ErrorCodeSplit {
  readonly before: string;
  readonly match: string;
  readonly after: string;
}

export interface SeverityChip {
  readonly className: string;
  readonly label: string;
}

export interface ResolutionChoice {
  readonly resolution: IncidentResolution;
  readonly iconId: string;
  readonly title: string;
  readonly detail: string;
}

export interface ResolutionSummary {
  readonly tier: IncidentTier;
  readonly verdict: string;
  readonly outcome: string;
  readonly lessonsText: string;
  readonly xpText: string;
}

type IncidentResolvedEvent = Extract<DomainEvent, { type: "IncidentResolved" }>;

/** Visible glyph per tapped state; state is never carried by colour alone. */
export const LOG_ROW_GLYPH: Readonly<Record<LogRowState, string>> = {
  idle: "",
  matched: "✓",
  wrong: "✗",
};

/** Screen-reader suffix per tapped state. */
export const LOG_ROW_STATE_LABEL: Readonly<Record<LogRowState, string>> = {
  idle: "",
  matched: "root cause, matched",
  wrong: "not the root cause",
};

export const SEVERITY_CHIPS: Readonly<Record<BugSeverity, SeverityChip>> = {
  minor: { className: "chip", label: "Minor" },
  major: { className: "chip chip-sense", label: "Major" },
  critical: { className: "chip chip-danger", label: "Critical" },
};

export const RESOLUTION_CHOICES: readonly ResolutionChoice[] = [
  {
    resolution: "rollback",
    iconId: "rollback",
    title: "Rollback",
    detail: "Safe · feature pulled 60 s",
  },
  {
    resolution: "hotfix",
    iconId: "wrench",
    title: "Hotfix",
    detail: "Fast · small chance of a new bug",
  },
];

const TIER_VERDICTS: Readonly<Record<IncidentTier, string>> = {
  S: "Textbook response",
  A: "Sharp triage",
  B: "Solid recovery",
  C: "Survived it",
};

const RESOLUTION_OUTCOMES: Readonly<Record<IncidentResolution, string>> = {
  rollback: "Rolled back · feature paused for 60 s",
  hotfix: "Hotfix shipped · fingers crossed",
};

/** The active incident, or null when no incident minigame is running. */
export function activeIncident(state: GameState): IncidentState | null {
  const event = state.events.activeEvent;
  return event?.kind === "incident" ? event : null;
}

/** Tapped state of one log row. */
export function logRowState(line: IncidentLogLine): LogRowState {
  if (!line.tapped) return "idle";
  return line.isRootCause ? "matched" : "wrong";
}

/** Splits a log line around the first occurrence of the error code (empty `match` when absent). */
export function splitOnErrorCode(text: string, errorCode: string): ErrorCodeSplit {
  const at = errorCode ? text.indexOf(errorCode) : -1;
  if (at < 0) return { before: text, match: "", after: "" };
  return {
    before: text.slice(0, at),
    match: errorCode,
    after: text.slice(at + errorCode.length),
  };
}

/** "1/2 matched" progress label. */
export function matchProgressText(matched: number, required: number): string {
  return `${String(Math.max(0, matched))}/${String(Math.max(0, required))} matched`;
}

/** Progress 0..1 for the match meter. */
export function matchProgressRatio(matched: number, required: number): number {
  if (required <= 0) return 1;
  return Math.min(1, Math.max(0, matched / required));
}

/** Elapsed MTTR clock ("0:42"), floored so the timer never jumps ahead of real time. */
export function mttrClock(elapsedSec: number): string {
  return formatCountdown(Math.floor(Math.max(0, elapsedSec)));
}

/** Copy for the post-incident resolution card. */
export function resolutionSummary(event: IncidentResolvedEvent): ResolutionSummary {
  return {
    tier: event.tier,
    verdict: TIER_VERDICTS[event.tier],
    outcome: RESOLUTION_OUTCOMES[event.resolution],
    lessonsText: `+${formatNumber(event.lessonsEarned)} Lessons`,
    xpText: `+${formatNumber(event.xpEarned)} XP`,
  };
}

/** Finds the last IncidentResolved event in a batch, if any. */
export function findIncidentResolved(events: readonly DomainEvent[]): IncidentResolvedEvent | null {
  let found: IncidentResolvedEvent | null = null;
  for (const event of events) {
    if (event.type === "IncidentResolved") found = event;
  }
  return found;
}
