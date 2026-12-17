/**
 * Review Queue bar under the stage strip. It only appears when there are LGTM'd commits waiting for an
 * optional second look (ticket progress lives in the editor's ticket bar; Open PR in the Next-step guide).
 */
import { button, el, icon, srOnly, writeClass, writeHidden, writeText } from "./dom";

export interface SprintBar {
  readonly element: HTMLDivElement;
  readonly queueButton: HTMLButtonElement;
  readonly queueCount: HTMLSpanElement;
  readonly queueSr: HTMLSpanElement;
  readonly hint: HTMLSpanElement;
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

/** Builds the queue bar; the caller wires the button. */
export function createSprintBar(): SprintBar {
  const queueCount = el("span", "num");
  const queueSr = srOnly();
  const bar: SprintBar = {
    element: el("div", "sprint"),
    queueButton: buildQueueButton(queueCount, queueSr),
    queueCount,
    queueSr,
    hint: el("span", "eta"),
  };
  bar.element.append(bar.hint, bar.queueButton);
  return bar;
}

/** Shows the bar only with a non-empty queue and keeps the visible + screen-reader counts in sync. */
export function renderSprintActions(
  bar: SprintBar,
  queueLength: number,
  isSuggested: boolean,
): void {
  writeHidden(bar.element, queueLength === 0);
  writeClass(bar.queueButton, "is-suggested", isSuggested);
  writeText(bar.queueCount, ` · ${String(queueLength)}`);
  const noun = queueLength === 1 ? "commit" : "commits";
  writeText(bar.hint, isSuggested ? "Out of tokens? Review for free XP." : "Optional · earns XP");
  const hint = isSuggested ? ", reviewing costs no tokens" : "";
  writeText(bar.queueSr, `, ${String(queueLength)} ${noun} to review${hint}`);
}
