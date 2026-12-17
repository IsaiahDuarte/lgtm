/**
 * Incident triage log: one 44px mono `<button>` per log line. Rows are built once per incident
 * (keyed by incident id + line count) and afterwards only touched through guarded writes.
 */
import type { IncidentLogLine, IncidentState } from "../core/domain-types";
import { button, el, icon, srOnly, writeAttr, writeHidden, writeText } from "./dom";
import {
  LOG_ROW_GLYPH,
  LOG_ROW_STATE_LABEL,
  logRowState,
  splitOnErrorCode,
} from "./incident-model";

export interface IncidentLog {
  readonly element: HTMLOListElement;
  update(incident: IncidentState, isEasyMode: boolean): void;
}

interface LogRow {
  readonly button: HTMLButtonElement;
  readonly glyph: HTMLSpanElement;
  readonly before: HTMLSpanElement;
  readonly mark: HTMLElement;
  readonly after: HTMLSpanElement;
  readonly hint: HTMLSpanElement;
  readonly stateText: HTMLSpanElement;
}

function buildRow(lineIndex: number, onTap: (lineIndex: number) => void): LogRow {
  const row = button("log-row mono");
  const glyph = el("span", "log-glyph");
  glyph.setAttribute("aria-hidden", "true");
  const text = el("span", "log-text");
  const before = el("span");
  const mark = el("mark", "log-code");
  const after = el("span");
  text.append(before, mark, after);
  const hint = el("span", "log-hint");
  hint.append(icon("flame", "icon-xs"), srOnly(", likely root cause"));
  const stateText = srOnly();
  row.append(glyph, text, hint, stateText);
  row.addEventListener("click", () => {
    if (row.getAttribute("aria-disabled") !== "true") onTap(lineIndex);
  });
  return { button: row, glyph, before, mark, after, hint, stateText };
}

function updateRow(row: LogRow, line: IncidentLogLine, errorCode: string, isEasy: boolean): void {
  const split = splitOnErrorCode(line.text, errorCode);
  writeText(row.before, split.before);
  writeText(row.mark, split.match);
  writeHidden(row.mark, split.match === "");
  writeText(row.after, split.after);
  const state = logRowState(line);
  writeAttr(row.button, "data-state", state);
  writeAttr(row.button, "aria-disabled", line.tapped ? "true" : null);
  writeText(row.glyph, LOG_ROW_GLYPH[state]);
  const label = LOG_ROW_STATE_LABEL[state];
  writeText(row.stateText, label ? `, ${label}` : "");
  writeHidden(row.hint, !(isEasy && line.isRootCause && !line.tapped));
}

/** Creates the triage log list; `onTap(lineIndex)` dispatches IncidentTapLogLine. */
export function createIncidentLog(onTap: (lineIndex: number) => void): IncidentLog {
  const element = el("ol", "incident-log");
  element.setAttribute("aria-label", "Incident log lines");
  let rows: LogRow[] = [];
  let signature = "";

  function rebuild(incident: IncidentState): void {
    rows = incident.logLines.map((line) => buildRow(line.index, onTap));
    element.replaceChildren(
      ...rows.map((row) => {
        const item = el("li");
        item.append(row.button);
        return item;
      }),
    );
  }

  return {
    element,
    update(incident, isEasyMode) {
      const nextSignature = `${incident.id}:${String(incident.logLines.length)}`;
      if (nextSignature !== signature) {
        signature = nextSignature;
        rebuild(incident);
      }
      incident.logLines.forEach((line, index) => {
        const row = rows[index];
        if (row) updateRow(row, line, incident.errorCode, isEasyMode);
      });
    },
  };
}
