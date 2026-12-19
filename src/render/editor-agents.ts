/**
 * Act 2-3 agent strip under the PR Card: live Quill Swarm mini-lanes (only with 2+ lanes) and the
 * Quill 3 Reasoning "Thinking…" bubble (only while a hunk is stalled; tap it to read the monologue).
 * Hidden entirely otherwise, so Act 1 shows nothing new. Guarded writes only.
 */
import { getSwarmLanesSnapshot } from "../core/selectors/swarm-selectors";
import { selectQuirkCuesView } from "../core/selectors/v6-selectors";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeHidden, writeText } from "./dom";
import { createSwarmLanes } from "./swarm-lanes-view";
import type { Dispatch } from "./view";

export interface AgentStripView {
  readonly element: HTMLDivElement;
  update(state: GameState): void;
}

/** Creates the strip; the bubble dispatches `TapThinkingBubble`. */
export function createAgentStrip(dispatch: Dispatch): AgentStripView {
  const element = el("div", "agents");
  const lanes = createSwarmLanes();
  const bubble = button("think hit");
  const bubbleText = el("span", "think-text");
  const bubbleLabel = el("span", "think-lbl", "Thinking…");
  bubble.append(icon("quill", "icon-sm"), bubbleLabel, bubbleText);
  bubble.addEventListener("click", () => {
    dispatch({ type: "TapThinkingBubble" });
  });
  element.append(lanes.element, bubble);
  return {
    element,
    update(state) {
      const snapshot = getSwarmLanesSnapshot(state);
      const text = state.thinkingBubbleText;
      writeHidden(element, snapshot.length === 0 && text === null);
      writeHidden(lanes.element, snapshot.length === 0);
      lanes.update(snapshot);
      writeHidden(bubble, text === null);
      writeText(bubbleText, text ?? "");
      // V6 Reasoning quirk: tapping the stall primes a guaranteed crit on the next accept.
      const isCritOffer = text !== null && !selectQuirkCuesView(state).critPrimed;
      writeAttr(bubble, "data-crit-offer", isCritOffer ? "true" : null);
      writeText(bubbleLabel, isCritOffer ? "Thinking… · tap: next hunk crits" : "Thinking…");
    },
  };
}
