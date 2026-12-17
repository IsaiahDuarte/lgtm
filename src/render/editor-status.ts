/**
 * Calm 1-line status strip right above the diff (`div.status-strip`): a transient outcome note
 * (Eagle Eye, review result, missed bug, line looked fine, PR bounced, shipped), else the "tap the
 * buggy line" cue while reviewing or a first-hunks tip; plus the Act 2-3 agent strip. Hidden
 * entirely when nothing is relevant, because the dock's label already says what to do.
 */
import type { GameState } from "../core/state";
import { el, icon, writeAttr, writeHidden, writeText } from "./dom";
import { statusCue } from "./objective-model";
import type { StatusNote } from "./review-feedback";

/** Status strip handle; `update` takes an optional transient note that wins over the cue. */
export interface StatusStripView {
  readonly element: HTMLDivElement;
  update(state: GameState, note: StatusNote | null): void;
}

/** Creates the strip; `extra` (the agent lanes / Thinking bubble) sits under the line. */
export function createStatusStrip(extra: HTMLElement): StatusStripView {
  const element = el("div", "status-strip");
  const line = el("p", "status-line");
  const text = el("span");
  line.append(icon("arrow-right", "icon-sm status-icon"), text);
  element.append(line, extra);
  return {
    element,
    update(state, note) {
      const cue = note?.text ?? statusCue(state);
      writeHidden(line, cue === null);
      writeText(text, cue ?? "");
      writeAttr(line, "data-tone", note?.tone ?? null);
      writeHidden(element, cue === null && extra.hidden);
    },
  };
}
