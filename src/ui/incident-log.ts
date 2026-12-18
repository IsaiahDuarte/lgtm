/**
 * Incident takeover log: one structured row per log line. The 44px row button marks the line as
 * inspected (checkbox ☐ → ✓ matched / ✗ not it), with a severity badge and one concise summary
 * line; a separate chevron button expands the full raw text (so a 7-line URL never explodes the
 * list at 360px). Root-cause status is only shown after a tap (or by the existing Easy Mode hint).
 * Rows are built once per incident and afterwards only touched through guarded writes.
 */
import type { IncidentLogLine, IncidentState } from "../core/domain-types";
import { button, el, icon, srOnly, writeAttr, writeHidden, writeText } from "./dom";
import {
  LOG_KIND_LABEL,
  LOG_ROW_STATE_LABEL,
  logKind,
  logRowState,
  logSummary,
  splitOnErrorCode,
} from "./incident-model";

export interface IncidentLog {
  readonly element: HTMLOListElement;
  update(incident: IncidentState, isEasyMode: boolean): void;
}

interface LogRow {
  readonly item: HTMLLIElement;
  readonly row: HTMLButtonElement;
  readonly kind: HTMLSpanElement;
  readonly summary: HTMLSpanElement;
  readonly hint: HTMLSpanElement;
  readonly stateText: HTMLSpanElement;
  readonly expand: HTMLButtonElement;
  readonly detail: HTMLElement;
  readonly before: HTMLSpanElement;
  readonly mark: HTMLElement;
  readonly after: HTMLSpanElement;
}

let detailSeq = 0;

function buildDetail(): Pick<LogRow, "detail" | "before" | "mark" | "after"> {
  detailSeq += 1;
  const detail = el("code", "log-detail");
  detail.id = `log-detail-${String(detailSeq)}`;
  detail.hidden = true;
  const before = el("span");
  const mark = el("mark", "log-code");
  const after = el("span");
  detail.append(before, mark, after);
  return { detail, before, mark, after };
}

function buildRow(lineIndex: number, onTap: (lineIndex: number) => void): LogRow {
  const row = button("log-row");
  const check = el("span", "log-check");
  check.setAttribute("aria-hidden", "true");
  check.append(icon("check", "icon-xs log-ico-ok"), icon("x", "icon-xs log-ico-no"));
  const kind = el("span", "log-kind");
  const summary = el("span", "log-summary");
  const hint = el("span", "log-hint");
  hint.append(icon("flame", "icon-xs"), srOnly(", likely root cause"));
  const stateText = srOnly();
  row.append(check, kind, summary, hint, stateText);
  row.addEventListener("click", () => {
    if (row.getAttribute("aria-disabled") !== "true") onTap(lineIndex);
  });
  const parts = buildDetail();
  const expand = button("log-expand");
  expand.setAttribute("aria-expanded", "false");
  expand.setAttribute("aria-controls", parts.detail.id);
  expand.setAttribute("aria-label", "Show the full log line");
  expand.append(icon("chev-down", "icon-sm"));
  expand.addEventListener("click", () => {
    const isOpen = expand.getAttribute("aria-expanded") === "true";
    expand.setAttribute("aria-expanded", isOpen ? "false" : "true");
    parts.detail.hidden = isOpen;
  });
  const item = el("li", "log-item");
  item.append(row, expand, parts.detail);
  return { item, row, kind, summary, hint, stateText, expand, ...parts };
}

function updateRow(row: LogRow, line: IncidentLogLine, errorCode: string, isEasy: boolean): void {
  const kind = logKind(line);
  writeAttr(row.kind, "data-kind", kind);
  writeText(row.kind, LOG_KIND_LABEL[kind]);
  writeText(row.summary, logSummary(line));
  const split = splitOnErrorCode(line.text, errorCode);
  writeText(row.before, split.before);
  writeText(row.mark, split.match);
  writeHidden(row.mark, split.match === "");
  writeText(row.after, split.after);
  const state = logRowState(line);
  writeAttr(row.item, "data-state", state);
  writeAttr(row.row, "aria-disabled", line.tapped ? "true" : null);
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
  return {
    element,
    update(incident, isEasyMode) {
      const nextSignature = `${incident.id}:${String(incident.logLines.length)}`;
      if (nextSignature !== signature) {
        signature = nextSignature;
        rows = incident.logLines.map((line) => buildRow(line.index, onTap));
        element.replaceChildren(...rows.map((row) => row.item));
      }
      incident.logLines.forEach((line, index) => {
        const row = rows[index];
        if (row) updateRow(row, line, incident.errorCode, isEasyMode);
      });
    },
  };
}
