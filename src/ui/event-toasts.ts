/**
 * Event toast & Golden Prompt overlay (`div.event-layer`): shows one queued milestone / perf-review
 * toast at a time, a 3-second heads-up pill for pending warnings, the drifting Golden Prompt sticky
 * note (`TapGoldenPrompt`), and the active burst pill. Guarded DOM writes only; CSP-safe CSSOM.
 */
import type { GoldenPromptState, PendingEventWarning } from "../core/domain-types";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeClass, writeHidden, writeStyle, writeText } from "./dom";
import {
  enqueueToasts,
  goldenActiveText,
  goldenNoteCountdown,
  goldenNotePosition,
  toastsForEvents,
} from "./event-toast-model";
import type { ToastItem } from "./event-toast-model";
import type { UiContext, UiView } from "./view";

const TOAST_VISIBLE_MS = 4500;

interface ToastNodes {
  readonly card: HTMLDivElement;
  readonly iconUse: SVGUseElement | null;
  readonly title: HTMLParagraphElement;
  readonly body: HTMLParagraphElement;
  readonly reward: HTMLSpanElement;
  readonly close: HTMLButtonElement;
}

interface GoldenNodes {
  readonly note: HTMLButtonElement;
  readonly noteTime: HTMLSpanElement;
  readonly pill: HTMLDivElement;
  readonly pillText: HTMLSpanElement;
}

interface WarningNodes {
  readonly pill: HTMLDivElement;
  readonly iconUse: SVGUseElement | null;
  readonly text: HTMLSpanElement;
}

function buildToast(onDismiss: () => void): ToastNodes {
  const card = el("div", "toast");
  card.setAttribute("role", "status");
  card.hidden = true;
  const glyph = icon("star", "toast-icon");
  const text = el("div", "toast-txt");
  const title = el("p", "toast-title");
  const body = el("p", "toast-body");
  text.append(title, body);
  const reward = el("span", "chip chip-ok toast-reward num");
  reward.hidden = true;
  const close = button("icon-btn toast-close");
  close.setAttribute("aria-label", "Dismiss notification");
  close.append(icon("x", "icon-sm"));
  close.addEventListener("click", onDismiss);
  card.append(glyph, text, reward, close);
  return { card, iconUse: glyph.querySelector("use"), title, body, reward, close };
}

function buildWarning(): WarningNodes {
  const pill = el("div", "warning-pill");
  pill.setAttribute("role", "status");
  pill.hidden = true;
  const glyph = icon("alert", "icon-sm");
  const text = el("span");
  pill.append(glyph, text);
  return { pill, iconUse: glyph.querySelector("use"), text };
}

function buildGolden(onTap: () => void): GoldenNodes {
  const note = button("golden-note");
  note.hidden = true;
  const noteTime = el("span", "golden-time num");
  note.append(icon("sparkle", "icon-sm"), el("span", "golden-lbl", "Golden Prompt"), noteTime);
  note.addEventListener("click", onTap);

  const pill = el("div", "golden-pill");
  pill.hidden = true;
  const pillText = el("span", "num");
  pill.append(icon("sparkle", "icon-sm"), pillText);
  return { note, noteTime, pill, pillText };
}

function renderToast(nodes: ToastNodes, item: ToastItem | null): void {
  writeHidden(nodes.card, item === null);
  if (item === null) return;
  writeClass(nodes.card, "is-perf", item.kind === "perf_review");
  if (nodes.iconUse) {
    writeAttr(nodes.iconUse, "href", item.kind === "perf_review" ? "#i-brief" : "#i-star");
  }
  writeText(nodes.title, item.title);
  writeText(nodes.body, item.body);
  writeHidden(nodes.body, item.body === "");
  writeText(nodes.reward, item.reward ?? "");
  writeHidden(nodes.reward, item.reward === null);
}

function renderWarning(nodes: WarningNodes, warning: PendingEventWarning | null): void {
  writeHidden(nodes.pill, warning === null);
  if (warning === null) return;
  const isIncident = warning.kind === "incident";
  writeClass(nodes.pill, "is-incident", isIncident);
  if (nodes.iconUse) {
    writeAttr(nodes.iconUse, "href", isIncident ? "#i-alert" : "#i-sparkle");
  }
  writeText(nodes.text, warning.message);
}

function renderGolden(nodes: GoldenNodes, active: GoldenPromptState | null): void {
  const isDrifting = active?.phase === "drifting";
  const isActive = active?.phase === "active";
  writeHidden(nodes.note, !isDrifting);
  writeHidden(nodes.pill, !isActive);
  if (active && isDrifting) {
    const pos = goldenNotePosition(active.id);
    const countdown = goldenNoteCountdown(active.remainingSec);
    writeStyle(nodes.note, "--gx", pos.x.toFixed(3));
    writeStyle(nodes.note, "--gy", pos.y.toFixed(3));
    writeText(nodes.noteTime, countdown);
    writeAttr(
      nodes.note,
      "aria-label",
      `Golden Prompt! Tap for 10 seconds of perfect vibes. ${countdown} remaining.`,
    );
  }
  if (active && isActive) {
    writeText(nodes.pillText, goldenActiveText(active.remainingSec));
  }
}

class EventToastsController {
  readonly element = el("div", "event-layer");
  private readonly toastNodes: ToastNodes;
  private readonly warningNodes = buildWarning();
  private readonly goldenNodes: GoldenNodes;
  private queue: readonly ToastItem[] = [];
  private activeToast: ToastItem | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly ctx: UiContext) {
    this.toastNodes = buildToast(() => {
      this.advanceToast();
    });
    this.goldenNodes = buildGolden(() => {
      this.ctx.dispatch({ type: "TapGoldenPrompt" });
    });
    const stack = el("div", "toast-stack");
    stack.append(this.warningNodes.pill, this.goldenNodes.pill, this.toastNodes.card);
    this.element.append(stack, this.goldenNodes.note);
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    const incoming = toastsForEvents(events, state);
    if (incoming.length > 0) {
      this.queue = enqueueToasts(this.queue, incoming);
      if (this.activeToast === null) this.advanceToast();
    }
    renderWarning(this.warningNodes, state.events.pendingWarning);
    const activeEvent = state.events.activeEvent;
    renderGolden(this.goldenNodes, activeEvent?.kind === "golden_prompt" ? activeEvent : null);
  }

  destroy(): void {
    clearTimeout(this.toastTimer);
    this.element.remove();
  }

  private advanceToast(): void {
    clearTimeout(this.toastTimer);
    const [next, ...rest] = this.queue;
    this.queue = rest;
    this.activeToast = next ?? null;
    renderToast(this.toastNodes, this.activeToast);
    if (this.activeToast !== null) {
      this.toastTimer = setTimeout(() => {
        this.advanceToast();
      }, TOAST_VISIBLE_MS);
    }
  }
}

/** Creates the milestone / perf-review toast and Golden Prompt overlay layer. */
export function createEventToasts(ctx: UiContext): UiView {
  const controller = new EventToastsController(ctx);
  return {
    element: controller.element,
    update: (state, events) => {
      controller.update(state, events);
    },
    destroy: () => {
      controller.destroy();
    },
  };
}
