/**
 * Guided Tutorial Card view (`div.first-hint`): compact Tactile Terminal walkthrough card pinned
 * above the dock with a step kicker (`Step 1/6`), progress pips, title, 1-sentence explanation,
 * one-tap `Skip` button, and per-step `×` dismiss. Lets taps outside its buttons fall through to
 * the editor, pulses the taught control via `data-hint`, and persists dismissals via core commands.
 */
import type { Command } from "../core/commands";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeClass, writeHidden, writeText } from "./dom";
import {
  GUIDE_STEP_TOTAL,
  hintCommandsForEvents,
  selectFirstRunHint,
  skipGuideCommands,
} from "./first-run-hints-model";
import type { FirstRunHint } from "./first-run-hints-model";
import type { UiContext, UiView } from "./view";

interface HintDom {
  readonly element: HTMLDivElement;
  readonly kicker: HTMLSpanElement;
  readonly pipsWrap: HTMLSpanElement;
  readonly pips: readonly HTMLElement[];
  readonly title: HTMLParagraphElement;
  readonly text: HTMLParagraphElement;
  readonly skip: HTMLButtonElement;
  readonly close: HTMLButtonElement;
}

function buildHintDom(): HintDom {
  const element = el("div", "first-hint");
  element.hidden = true;

  const head = el("div", "first-hint-head");
  const kicker = el("span", "first-hint-kicker");
  const pipsWrap = el("span", "first-hint-pips");
  pipsWrap.setAttribute("aria-hidden", "true");
  const pips: HTMLElement[] = [];
  for (let idx = 0; idx < GUIDE_STEP_TOTAL; idx += 1) {
    const dot = el("i");
    pips.push(dot);
    pipsWrap.append(dot);
  }
  const skip = button("first-hint-skip", "Skip");
  skip.setAttribute("aria-label", "Skip guided tutorial");
  const close = button("first-hint-x");
  close.setAttribute("aria-label", "Dismiss tip");
  close.append(icon("x", "icon-sm"));
  head.append(icon("quill", "icon-sm first-hint-ico"), kicker, pipsWrap, skip, close);

  const title = el("p", "first-hint-title");
  const text = el("p", "first-hint-txt");
  text.setAttribute("role", "status");
  text.setAttribute("aria-live", "polite");

  element.append(head, title, text);
  return { element, kicker, pipsWrap, pips, title, text, skip, close };
}

class FirstRunHintsController {
  readonly dom = buildHintDom();
  private state: GameState | null = null;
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
    this.dom.skip.addEventListener("click", () => {
      this.skipAll();
    });
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.state = state;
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
    writeText(this.dom.kicker, hint?.kicker ?? "");
    writeText(this.dom.title, hint?.title ?? "");
    writeText(this.dom.text, hint?.caption ?? "");
    writeAttr(this.dom.element, "data-step", hint?.id ?? null);
    writeAttr(this.host, "data-hint", hint?.target ?? null);

    const step = hint?.step ?? null;
    writeHidden(this.dom.pipsWrap, step === null);
    writeHidden(this.dom.skip, step === null);
    if (step !== null) {
      this.dom.pips.forEach((dot, idx) => {
        writeClass(dot, "is-done", idx + 1 < step.current);
        writeClass(dot, "is-now", idx + 1 === step.current);
      });
    }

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

  private returnFocusIfNeeded(): void {
    if (this.dom.element.contains(document.activeElement)) {
      this.host.querySelector<HTMLElement>("button.dock-primary")?.focus();
    }
  }

  private dismissCurrent(): void {
    const hint = this.current;
    if (hint === null) return;
    this.returnFocusIfNeeded();
    this.enqueue([{ type: "DismissTutorialStep", stepId: hint.id }]);
  }

  private skipAll(): void {
    if (this.state === null) return;
    this.returnFocusIfNeeded();
    this.enqueue(skipGuideCommands(this.state));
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

/** Creates the guided walkthrough card; `host` receives `data-hint` while a step is active. */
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
