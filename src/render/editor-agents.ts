/**
 * Act 2-3 agent strip under the Next-step guide: Quill Swarm lane badges (only with 2+ lanes) and the
 * Quill 3 Reasoning "Thinking…" bubble (only while a hunk is stalled; tap it to read the monologue).
 * Hidden entirely otherwise, so Act 1 shows nothing new. Guarded writes only.
 */
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeHidden, writeText } from "./dom";
import type { Dispatch } from "./view";

const BUSY_STATUSES: ReadonlySet<string> = new Set(["streaming", "pending", "reviewing"]);

export interface AgentStripView {
  readonly element: HTMLDivElement;
  update(state: GameState): void;
}

function laneBusy(state: GameState, lane: number): boolean {
  return state.editor.hunks.some(
    (hunk) => hunk.laneIndex === lane && BUSY_STATUSES.has(hunk.status),
  );
}

/** Rebuilds the lane badges only when the lane count changes; returns the current badges. */
function syncLanes(list: HTMLUListElement, lanes: HTMLLIElement[], count: number): HTMLLIElement[] {
  if (lanes.length === count) return lanes;
  const next = Array.from({ length: count }, (_, index) =>
    el("li", "lane", `Lane ${String(index + 1)}`),
  );
  list.replaceChildren(...next);
  return next;
}

/** Creates the strip; the bubble dispatches `TapThinkingBubble`. */
export function createAgentStrip(dispatch: Dispatch): AgentStripView {
  const element = el("div", "agents");
  const group = el("ul", "lanes");
  group.setAttribute("aria-label", "Swarm lanes");
  let lanes: HTMLLIElement[] = [];
  const bubble = button("think");
  const bubbleText = el("span", "think-text");
  bubble.append(icon("quill", "icon-sm"), el("span", "think-lbl", "Thinking…"), bubbleText);
  bubble.addEventListener("click", () => {
    dispatch({ type: "TapThinkingBubble" });
  });
  element.append(group, bubble);
  return {
    element,
    update(state) {
      const count = state.swarmLaneCount > 1 ? state.swarmLaneCount : 0;
      const text = state.thinkingBubbleText;
      writeHidden(element, count === 0 && text === null);
      writeHidden(group, count === 0);
      lanes = syncLanes(group, lanes, count);
      lanes.forEach((lane, index) => {
        writeAttr(lane, "data-busy", laneBusy(state, index) ? "true" : null);
      });
      writeHidden(bubble, text === null);
      writeText(bubbleText, text ?? "");
    },
  };
}
