/**
 * Sprint bar under the stage strip: hunks committed toward the active ticket (segments, or a meter
 * past the cap), the ticket heading, and the two quiet actions: Open PR and the Review Queue.
 */
import {
  button,
  el,
  icon,
  srOnly,
  writeAttr,
  writeClass,
  writeHidden,
  writeStyle,
  writeText,
} from "./dom";
import type { SprintModel } from "./pipeline-status-model";

export interface SprintBar {
  readonly element: HTMLDivElement;
  readonly segs: HTMLSpanElement;
  readonly meter: HTMLSpanElement;
  readonly count: HTMLSpanElement;
  readonly eta: HTMLSpanElement;
  readonly openPrButton: HTMLButtonElement;
  readonly queueButton: HTMLButtonElement;
  readonly queueCount: HTMLSpanElement;
  readonly queueSr: HTMLSpanElement;
  segmentCount: number;
}

function buildOpenPrButton(): HTMLButtonElement {
  const node = button("btn btn-sm btn-ghost hit sprint-action open-pr");
  node.append(icon("up", "icon-sm"), el("span", "lbl", "Open PR"));
  return node;
}

function buildQueueButton(
  queueCount: HTMLSpanElement,
  queueSr: HTMLSpanElement,
): HTMLButtonElement {
  const node = button("btn btn-sm hit sprint-action queue-btn");
  queueCount.setAttribute("aria-hidden", "true");
  node.append(icon("queue", "icon-sm"), el("span", "lbl", "Review queue"), queueCount, queueSr);
  return node;
}

/** Builds the sprint bar; the caller wires the two action buttons. */
export function createSprintBar(): SprintBar {
  const queueCount = el("span", "num");
  const queueSr = srOnly();
  const bar: SprintBar = {
    element: el("div", "sprint"),
    segs: el("span", "segs"),
    meter: el("span", "meter meter-accent"),
    count: el("span", "count"),
    eta: el("span", "eta"),
    openPrButton: buildOpenPrButton(),
    queueButton: buildQueueButton(queueCount, queueSr),
    queueCount,
    queueSr,
    segmentCount: 0,
  };
  bar.element.setAttribute("role", "group");
  bar.segs.setAttribute("aria-hidden", "true");
  bar.meter.setAttribute("aria-hidden", "true");
  bar.element.append(
    el("span", "lbl", "Sprint"),
    bar.segs,
    bar.meter,
    bar.count,
    bar.eta,
    bar.openPrButton,
    bar.queueButton,
  );
  return bar;
}

function renderSegments(bar: SprintBar, count: number, on: number): void {
  if (count !== bar.segmentCount) {
    bar.segs.replaceChildren(...Array.from({ length: count }, () => el("i")));
    bar.segmentCount = count;
  }
  Array.from(bar.segs.children).forEach((segment, index) => {
    writeClass(segment, "on", index < on);
  });
}

/** Applies the sprint model with guarded writes. */
export function renderSprintBar(bar: SprintBar, model: SprintModel): void {
  writeAttr(bar.element, "aria-label", model.ariaLabel);
  renderSegments(bar, model.segmentCount, model.segmentsOn);
  writeHidden(bar.segs, model.segmentCount === 0);
  writeHidden(bar.meter, !model.useMeter);
  if (model.useMeter) writeStyle(bar.meter, "--p", model.progress.toFixed(3));
  writeHidden(bar.count, !model.hasTicket);
  writeText(bar.count, model.countText);
  writeText(bar.eta, model.etaText);
}

/** Shows/hides the two actions and keeps the queue count (visible + screen-reader) in sync. */
export function renderSprintActions(
  bar: SprintBar,
  canOpenPr: boolean,
  queueLength: number,
  isSuggested: boolean,
): void {
  writeHidden(bar.openPrButton, !canOpenPr);
  writeHidden(bar.queueButton, queueLength === 0);
  writeClass(bar.queueButton, "is-suggested", isSuggested);
  writeText(bar.queueCount, ` · ${String(queueLength)}`);
  const noun = queueLength === 1 ? "commit" : "commits";
  const hint = isSuggested ? ", reviewing costs no tokens" : "";
  writeText(bar.queueSr, `, ${String(queueLength)} ${noun} to review${hint}`);
}
