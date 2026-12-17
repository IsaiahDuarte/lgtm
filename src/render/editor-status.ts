/**
 * Calm 1-line status strip under the ticket header (`div.status-strip`): a ship celebration, the
 * "tap the buggy line" cue while reviewing, or a first-hunks tip; plus the Act 2-3 agent strip.
 * Hidden entirely when nothing is relevant, because the dock's label already says what to do.
 */
import type { GameState } from "../core/state";
import { el, icon, writeAttr, writeHidden, writeText } from "./dom";
import { statusCue } from "./objective-model";

/** Status strip handle; `update` takes an optional transient ship note that wins over the cue. */
export interface StatusStripView {
  readonly element: HTMLDivElement;
  update(state: GameState, shipNote: string | null): void;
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
    update(state, shipNote) {
      const cue = shipNote ?? statusCue(state);
      writeHidden(line, cue === null);
      writeText(text, cue ?? "");
      writeAttr(line, "data-tone", shipNote === null ? null : "shipped");
      writeHidden(element, cue === null && extra.hidden);
    },
  };
}
