/**
 * First-run hint view: one ≤ 11-word caption pill pinned above the dock plus a `data-hint`
 * attribute on the layout host so CSS can pulse the right control. The pill lets taps fall through
 * to the editor (only its × catches them), resolves itself when the player acts, and contextual
 * hints retire after `autoDismissMs` on screen. Every dismissal persists via `DismissTutorialStep`.
 */
import type { Command } from "../core/commands";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeHidden, writeText } from "./dom";
import { hintCommandsForEvents, selectFirstRunHint } from "./first-run-hints-model";
import type { FirstRunHint } from "./first-run-hints-model";
import type { UiContext, UiView } from "./view";

interface HintDom {
  readonly element: HTMLDivElement;
  readonly text: HTMLSpanElement;
  readonly close: HTMLButtonElement;
}

function buildHintDom(): HintDom {
  const element = el("div", "first-hint");
  element.hidden = true;
  const text = el("span", "first-hint-txt");
  text.setAttribute("role", "status");
  text.setAttribute("aria-live", "polite");
  const close = button("first-hint-x");
  close.setAttribute("aria-label", "Dismiss tip");
  close.append(icon("x", "icon-sm"));
  element.append(icon("quill", "icon-sm first-hint-ico"), text, close);
  return { element, text, close };
}

class FirstRunHintsController {
  readonly dom = buildHintDom();
  private current: FirstRunHint | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private queued: Command[] = [];
  private pending = false;
  private destroyed = false;

  constructor(
    private readonly ctx: UiContext,
    private readonly host: HTMLElement,
  ) {
    this.dom.close.addEventListener("click", () => {
      this.dismissCurrent();
    });
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.show(selectFirstRunHint(state));
    this.enqueue(hintCommandsForEvents(state, events));
  }

  destroy(): void {
    this.destroyed = true;
    this.queued = [];
    this.clearTimer();
    writeAttr(this.host, "data-hint", null);
    this.dom.element.remove();
  }

  private show(hint: FirstRunHint | null): void {
    writeHidden(this.dom.element, hint === null);
    writeText(this.dom.text, hint?.caption ?? "");
    writeAttr(this.dom.element, "data-step", hint?.id ?? null);
    writeAttr(this.host, "data-hint", hint?.target ?? null);
    if (hint?.id === this.current?.id) return;
    this.current = hint;
    this.clearTimer();
    const ms = hint?.autoDismissMs ?? null;
    if (ms !== null) {
      this.timer = setTimeout(() => {
        this.timer = null;
        this.dismissCurrent();
      }, ms);
    }
  }

  private dismissCurrent(): void {
    const hint = this.current;
    if (hint === null) return;
    if (this.dom.element.contains(document.activeElement)) {
      this.host.querySelector<HTMLElement>("button.dock-primary")?.focus();
    }
    this.enqueue([{ type: "DismissTutorialStep", stepId: hint.id }]);
  }

  private clearTimer(): void {
    if (this.timer === null) return;
    clearTimeout(this.timer);
    this.timer = null;
  }

  private enqueue(commands: readonly Command[]): void {
    if (commands.length === 0) return;
    this.queued = [...this.queued, ...commands];
    if (this.pending) return;
    this.pending = true;
    // Defer so we never re-enter the shell while it is notifying subscribers.
    queueMicrotask(() => {
      this.pending = false;
      const batch = this.queued;
      this.queued = [];
      if (this.destroyed) return;
      for (const command of batch) this.ctx.dispatch(command);
    });
  }
}

/** Creates the hint caption; `host` receives `data-hint="primary|verdict|upgrade|flow"` while up. */
export function createFirstRunHints(ctx: UiContext, host: HTMLElement): UiView {
  const controller = new FirstRunHintsController(ctx, host);
  return {
    element: controller.dom.element,
    update: (state, events) => {
      controller.update(state, events);
    },
    destroy: () => {
      controller.destroy();
    },
  };
}
