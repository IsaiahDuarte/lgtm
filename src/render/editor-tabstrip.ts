/**
 * Editor ticket bar: the active ticket (`#3 Add a spinner`), its plain-English progress (`2 of 5
 * changes → PR` + bar), the model chip (once a second model is unlocked), the Flow mug (once the meter
 * starts filling) and an optional trailing pill (the `Review queue (N)` button, only with items).
 */
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeClass, writeHidden, writeStyle, writeText } from "./dom";
import type { FlowMugModel } from "./editor-flow";
import { flowMugModel } from "./editor-flow";
import { findTicket, modelDisplayName, ticketLabel } from "./hunk-meta";
import { changeProgress, changesText } from "./objective-model";
import type { Dispatch } from "./view";

/** Ticket bar handle; `update` performs guarded writes only. */
export interface TabStripView {
  readonly element: HTMLDivElement;
  update(state: GameState): void;
}

interface TabStripParts {
  readonly ticketId: HTMLSpanElement;
  readonly ticketTitle: HTMLSpanElement;
  readonly progress: HTMLSpanElement;
  readonly progressMeter: HTMLSpanElement;
  readonly progressText: HTMLSpanElement;
  readonly modelChip: HTMLSpanElement;
  readonly modelName: HTMLSpanElement;
  readonly mug: HTMLButtonElement;
  readonly mugText: HTMLSpanElement;
}

function buildMug(mugText: HTMLSpanElement): HTMLButtonElement {
  const mug = button("flow-mug");
  const ring = el("span", "ring");
  ring.setAttribute("aria-hidden", "true");
  ring.append(icon("mug"));
  mugText.setAttribute("aria-hidden", "true");
  mug.append(ring, mugText);
  return mug;
}

function buildParts(): TabStripParts {
  const mugText = el("span", "mug-text");
  const progressMeter = el("span", "meter meter-accent");
  progressMeter.setAttribute("aria-hidden", "true");
  const modelName = el("span");
  const modelChip = el("span", "model-chip");
  modelChip.append(icon("quill", "icon-sm"), modelName);
  return {
    ticketId: el("span", "tid"),
    ticketTitle: el("span", "ticket-title"),
    progress: el("span", "ticket-progress"),
    progressMeter,
    progressText: el("span", "num"),
    modelChip,
    modelName,
    mug: buildMug(mugText),
    mugText,
  };
}

function writeMug(parts: TabStripParts, model: FlowMugModel, meter: number): void {
  writeHidden(parts.mug, meter <= 0 && !model.isActive);
  writeStyle(parts.mug, "--fill", model.fill);
  writeClass(parts.mug, "is-ready", model.isReady);
  writeClass(parts.mug, "is-active", model.isActive);
  writeAttr(parts.mug, "aria-label", model.label);
  writeAttr(parts.mug, "aria-disabled", model.isReady ? null : "true");
  writeText(parts.mugText, model.isReady ? "Flow ready" : model.text);
}

function writeTicket(parts: TabStripParts, state: GameState): void {
  const label = ticketLabel(findTicket(state.sprint.activeTicketId));
  writeText(parts.ticketId, label.tid);
  writeText(parts.ticketTitle, label.title || "All tickets shipped");
  const progress = changeProgress(state);
  const ratio = progress.required > 0 ? progress.done / progress.required : 0;
  const text = changesText(progress.done, progress.required);
  writeHidden(parts.progress, !progress.hasTicket);
  writeStyle(parts.progressMeter, "--p", ratio.toFixed(3));
  writeText(parts.progressText, text);
  writeAttr(
    parts.progress,
    "aria-label",
    `${text.replace("→", "toward the")}: approve every change, then commit and open the PR`,
  );
}

/** Creates the ticket bar; the Flow mug dispatches `TriggerFlowState` only when ready. */
export function createTabStrip(
  dispatch: Dispatch,
  trailing: HTMLElement | null = null,
): TabStripView {
  const parts = buildParts();
  const element = el("div", "tabstrip");
  const top = el("div", "ticket-row");
  const ticket = el("span", "ticket");
  ticket.append(parts.ticketId, parts.ticketTitle);
  top.append(ticket, parts.modelChip, parts.mug);
  if (trailing) top.append(trailing);
  parts.progress.setAttribute("role", "img");
  parts.progress.append(parts.progressText, parts.progressMeter);
  element.append(top, parts.progress);
  let isReady = false;
  parts.mug.addEventListener("click", () => {
    if (isReady) dispatch({ type: "TriggerFlowState" });
  });
  return {
    element,
    update(state) {
      writeTicket(parts, state);
      writeHidden(parts.modelChip, state.model.unlockedModelIds.length < 2);
      writeText(parts.modelName, modelDisplayName(state.model.activeModelId));
      const model = flowMugModel(state.flow);
      isReady = model.isReady;
      writeMug(parts, model, state.flow.meter);
    },
  };
}
