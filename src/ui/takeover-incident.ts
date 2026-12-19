/**
 * Incident takeover pane: the outage in one line, the error code + match meter, and the structured
 * tappable log (tap the lines behind the outage; the dock then offers Rollback · safe / Hotfix).
 * After `IncidentResolved` the host flips it to the MTTR result card for a few seconds.
 */
import { getBugTypeDef } from "../core/content/bugs";
import type { IncidentState } from "../core/domain-types";
import type { GameState } from "../core/state";
import { el, writeAttr, writeHidden, writeStyle, writeText } from "./dom";
import { createIncidentLog } from "./incident-log";
import {
  activeIncident,
  LOG_KIND_LABEL,
  LOG_ROW_STATE_LABEL,
  logKind,
  logRowState,
  logSummary,
  matchProgressRatio,
  matchProgressText,
} from "./incident-model";
import type { ResolutionSummary } from "./incident-model";
import { createIncidentResult } from "./incident-result";
import type { UiContext } from "./view";

/** Status (not an instruction: the dock owns that) once every root-cause line is found. */
const RESOLVE_NOTE = "Root cause found.";

export interface IncidentPane {
  readonly element: HTMLElement;
  update(state: GameState): void;
  showResult(summary: ResolutionSummary | null): void;
}

interface LiveParts {
  readonly live: HTMLDivElement;
  readonly lede: HTMLParagraphElement;
  readonly code: HTMLElement;
  readonly meter: HTMLSpanElement;
  readonly progress: HTMLSpanElement;
  readonly hint: HTMLParagraphElement;
}

function buildLive(logList: HTMLElement): LiveParts {
  const live = el("div", "tk-incident-live");
  const lede = el("p", "tk-lede");
  const status = el("div", "tk-incident-status");
  const code = el("code", "incident-code");
  const meter = el("span", "meter meter-danger");
  meter.setAttribute("aria-hidden", "true");
  const progress = el("span", "tk-progress num");
  status.append(code, meter, progress);
  const hint = el("p", "tk-hint");
  live.append(lede, status, hint, logList);
  return { live, lede, code, meter, progress, hint };
}

function renderLive(parts: LiveParts, incident: IncidentState): void {
  writeText(parts.lede, getBugTypeDef(incident.bugType).incidentSummary);
  writeText(parts.code, incident.errorCode);
  const ratio = matchProgressRatio(incident.matchedCount, incident.requiredMatches);
  writeStyle(parts.meter, "--p", ratio.toFixed(3));
  writeText(parts.progress, matchProgressText(incident.matchedCount, incident.requiredMatches));
  writeHidden(parts.hint, incident.phase === "triage");
  writeText(parts.hint, RESOLVE_NOTE);
}

function syncLogRowLabels(list: HTMLElement, incident: IncidentState, isEasy: boolean): void {
  const rows = list.querySelectorAll<HTMLButtonElement>(".log-row");
  incident.logLines.forEach((line, index) => {
    const row = rows[index];
    if (!row) return;
    const kind = LOG_KIND_LABEL[logKind(line)];
    const summary = logSummary(line);
    const state = LOG_ROW_STATE_LABEL[logRowState(line)];
    const hint = isEasy && line.isRootCause && !line.tapped ? ", likely root cause" : "";
    const suffix = state ? `, ${state}` : "";
    writeAttr(row, "aria-label", `${kind}: ${summary}${hint}${suffix}`);
  });
}

/** Creates the pane; log taps dispatch `IncidentTapLogLine`. */
export function createIncidentPane(ctx: UiContext): IncidentPane {
  const element = el("section", "tk-pane tk-incident");
  const log = createIncidentLog((lineIndex) => {
    ctx.dispatch({ type: "IncidentTapLogLine", lineIndex });
  });
  const parts = buildLive(log.element);
  const result = createIncidentResult();
  result.element.hidden = true;
  element.append(parts.live, result.element);
  return {
    element,
    update(state) {
      const incident = activeIncident(state);
      if (incident === null) return;
      renderLive(parts, incident);
      log.update(incident, state.settings.easyMode);
      syncLogRowLabels(log.element, incident, state.settings.easyMode);
    },
    showResult(summary) {
      writeHidden(parts.live, summary !== null);
      writeHidden(result.element, summary === null);
      if (summary) result.show(summary);
    },
  };
}
