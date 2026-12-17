/** Editor tab strip: active file tab, ticket, model chip and the interactive Flow mug. */
import type { EditorHunk } from "../core/domain-types";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeClass, writeStyle, writeText } from "./dom";
import type { FlowMugModel } from "./editor-flow";
import { flowMugModel } from "./editor-flow";
import {
  UNTITLED_FILE_PATH,
  findTicket,
  modelDisplayName,
  resolveHunkFilePath,
  splitFilePath,
  ticketLabel,
} from "./hunk-meta";
import type { Dispatch } from "./view";

/** Tab strip handle; `update` performs guarded writes only. */
export interface TabStripView {
  readonly element: HTMLDivElement;
  update(state: GameState, activeHunk: EditorHunk | undefined): void;
}

interface TabStripParts {
  readonly fileName: HTMLSpanElement;
  readonly ticketId: HTMLSpanElement;
  readonly ticketTitle: HTMLSpanElement;
  readonly modelName: HTMLSpanElement;
  readonly mug: HTMLButtonElement;
  readonly mugText: HTMLSpanElement;
}

function buildFileTab(fileName: HTMLSpanElement): HTMLSpanElement {
  const tab = el("span", "etab");
  tab.setAttribute("aria-current", "true");
  tab.append(icon("file", "icon-sm"), fileName);
  return tab;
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
  return {
    fileName: el("span", "mono"),
    ticketId: el("span", "tid"),
    ticketTitle: el("span", "ticket-title"),
    modelName: el("span"),
    mug: buildMug(mugText),
    mugText,
  };
}

function writeMug(parts: TabStripParts, model: FlowMugModel): void {
  writeStyle(parts.mug, "--fill", model.fill);
  writeClass(parts.mug, "is-ready", model.isReady);
  writeClass(parts.mug, "is-active", model.isActive);
  writeAttr(parts.mug, "aria-label", model.label);
  writeAttr(parts.mug, "aria-disabled", model.isReady ? null : "true");
  writeText(parts.mugText, model.text);
}

/** Creates the tab strip; the Flow mug dispatches `TriggerFlowState` only when ready. */
export function createTabStrip(dispatch: Dispatch): TabStripView {
  const parts = buildParts();
  const element = el("div", "tabstrip");
  const ticket = el("span", "ticket");
  ticket.append(parts.ticketId, parts.ticketTitle);
  const modelChip = el("span", "model-chip");
  modelChip.append(icon("quill", "icon-sm"), parts.modelName);
  element.append(buildFileTab(parts.fileName), ticket, modelChip, parts.mug);
  let isReady = false;
  parts.mug.addEventListener("click", () => {
    if (isReady) dispatch({ type: "TriggerFlowState" });
  });
  return {
    element,
    update(state, activeHunk) {
      const path = activeHunk ? resolveHunkFilePath(activeHunk) : UNTITLED_FILE_PATH;
      writeText(parts.fileName, splitFilePath(path).name);
      const label = ticketLabel(findTicket(state.sprint.activeTicketId));
      writeText(parts.ticketId, label.tid);
      writeText(parts.ticketTitle, label.title);
      writeText(parts.modelName, modelDisplayName(state.model.activeModelId));
      const model = flowMugModel(state.flow);
      isReady = model.isReady;
      writeMug(parts, model);
    },
  };
}
