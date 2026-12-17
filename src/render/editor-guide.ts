/**
 * Next-step guide (`div.guide`) at the top of the editor: a four-step loop indicator
 * (Prompt → Check → Commit → Ship), one plain-English cue, and at most one action button. It is the
 * answer to "what do I do right now?"; guarded writes only.
 */
import type { Command } from "../core/commands";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeClass, writeHidden, writeText } from "./dom";
import type { Objective } from "./objective-model";
import { OBJECTIVE_STEPS, STEP_LABELS, stepIndex } from "./objective-model";
import type { Dispatch } from "./view";

/** Guide handle; `update` takes the precomputed objective plus an optional transient note. */
export interface GuideView {
  readonly element: HTMLDivElement;
  update(state: GameState, objective: Objective, note: string | null): void;
}

interface StepNodes {
  readonly item: HTMLLIElement;
  readonly dot: HTMLSpanElement;
}

function buildStep(label: string, index: number): StepNodes {
  const item = el("li", "step");
  const dot = el("span", "step-dot", String(index + 1));
  dot.setAttribute("aria-hidden", "true");
  item.append(dot, el("span", "step-lbl", label));
  return { item, dot };
}

function stepState(index: number, current: number): "done" | "current" | "todo" {
  if (index < current) return "done";
  return index === current ? "current" : "todo";
}

function renderSteps(steps: readonly StepNodes[], current: number): void {
  steps.forEach((step, index) => {
    const state = stepState(index, current);
    writeAttr(step.item, "data-state", state);
    writeAttr(step.item, "aria-current", state === "current" ? "step" : null);
    writeText(step.dot, state === "done" ? "✓" : String(index + 1));
  });
}

function buildStepList(): { readonly list: HTMLOListElement; readonly steps: StepNodes[] } {
  const list = el("ol", "steps");
  list.setAttribute("aria-label", "Loop: prompt, check, commit, ship");
  const steps = OBJECTIVE_STEPS.map((step, index) => buildStep(STEP_LABELS[step], index));
  list.append(...steps.map((step) => step.item));
  return { list, steps };
}

/** Creates the guide; the action button dispatches whatever command the objective carries. */
export function createGuide(dispatch: Dispatch): GuideView {
  const element = el("div", "guide");
  element.setAttribute("role", "group");
  element.setAttribute("aria-label", "Next step");
  const { list, steps } = buildStepList();
  const row = el("div", "guide-row");
  const cue = el("p", "cue");
  const cueIcon = icon("arrow-right", "icon-sm cue-icon");
  const cueText = el("span");
  cue.append(cueIcon, cueText);
  const action = button("btn guide-cta");
  const actionLabel = el("span");
  action.append(actionLabel);
  row.append(cue, action);
  element.append(list, row);
  let command: Command | null = null;
  action.addEventListener("click", () => {
    if (command) dispatch(command);
  });
  return {
    element,
    update(state, objective, note) {
      writeAttr(element, "data-focus", note === null ? objective.focus : "shipped");
      renderSteps(steps, stepIndex(objective.step));
      writeText(cueText, note ?? objective.cue);
      writeClass(cue, "is-note", note !== null);
      command = objective.action?.command ?? null;
      writeHidden(action, objective.action === null);
      if (objective.action === null) return;
      const hasActiveHunk = state.editor.hunks.some(
        (hunk) => hunk.status === "pending" || hunk.status === "reviewing",
      );
      writeClass(action, "btn-primary", !hasActiveHunk);
      writeText(actionLabel, objective.action.label);
      writeAttr(action, "aria-label", objective.action.ariaLabel || null);
    },
  };
}
