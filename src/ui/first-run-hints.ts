/**
 * First-run hint view: a ≤ 6-word caption band pinned to the top of the editor plus a
 * `data-hint` attribute on the layout host so CSS can pulse the right dock button. No floating
 * bubbles, no spotlight, no buttons — hints resolve themselves when the player acts.
 */
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { el, icon, writeAttr, writeHidden, writeText } from "./dom";
import { hintCommandsForEvents, selectFirstRunHint } from "./first-run-hints-model";
import type { UiContext, UiView } from "./view";

/** Creates the hint caption; `host` receives `data-hint="primary|verdict"` while a hint is up. */
export function createFirstRunHints(ctx: UiContext, host: HTMLElement): UiView {
  const element = el("p", "first-hint");
  const text = el("span", "first-hint-txt");
  element.hidden = true;
  element.setAttribute("role", "status");
  element.setAttribute("aria-live", "polite");
  element.append(icon("quill", "icon-sm"), text);
  let pending = false;
  let destroyed = false;
  let queued: ReturnType<typeof hintCommandsForEvents> = [];
  return {
    element,
    update(state: GameState, events: readonly DomainEvent[]) {
      const hint = selectFirstRunHint(state);
      writeHidden(element, hint === null);
      writeText(text, hint?.caption ?? "");
      writeAttr(host, "data-hint", hint?.target ?? null);
      const commands = hintCommandsForEvents(state, events);
      if (commands.length === 0) return;
      queued = [...queued, ...commands];
      if (pending) return;
      pending = true;
      // Defer so we never re-enter the shell while it is notifying subscribers.
      queueMicrotask(() => {
        pending = false;
        const batch = queued;
        queued = [];
        if (destroyed) return;
        for (const command of batch) ctx.dispatch(command);
      });
    },
    destroy() {
      destroyed = true;
      queued = [];
      writeAttr(host, "data-hint", null);
      element.remove();
    },
  };
}
