/**
 * PR Progress Strip (`div.pr-strip`): ONE recessed inset row shown while a PR is in flight (or
 * briefly after it ships), e.g. `Shipping PR #2 · Tests 2/4`, with 4 mini stage pips and a one-tap
 * action when the dock is busy elsewhere. Elevates only on `action` or `bounced`. Also owns the
 * compact `Review queue (N)` / `Queue N` pill (mounted in the ticket bar) and its modal sheet.
 */
import type { Command } from "../core/commands";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeClass, writeHidden, writeText } from "./dom";
import { isRateLimited } from "./pipeline-status-model";
import { PR_STEPS, buildPrStrip } from "./pr-strip-model";
import type { PrStripModel, ShippedPr } from "./pr-strip-model";
import { createReviewQueueSheet } from "./review-queue-sheet";
import type { ReviewQueueSheet } from "./review-queue-sheet";
import type { RenderContext, RenderView } from "./view";

/** How long a shipped PR stays on the strip as "Shipped to users ✓". */
const SHIPPED_FLASH_MS = 2600;

/** Pipeline view: `element` = the PR strip; mount `queuePill` in the ticket bar, `sheet` at the root. */
export interface PipelineView extends RenderView {
  readonly queuePill: HTMLButtonElement;
  readonly sheet: HTMLElement;
  openReviewQueue(opener?: HTMLElement | null): void;
}

interface StripNodes {
  readonly root: HTMLDivElement;
  readonly heading: HTMLSpanElement;
  readonly status: HTMLSpanElement;
  readonly more: HTMLSpanElement;
  readonly steps: readonly HTMLElement[];
  readonly action: HTMLButtonElement;
}

function buildStrip(onAction: () => void): StripNodes {
  const root = el("div", "pr-strip");
  root.setAttribute("role", "group");
  const line = el("p", "pr-line");
  line.setAttribute("aria-hidden", "true");
  const heading = el("span", "pr-heading");
  const status = el("span", "pr-status");
  const more = el("span", "pr-more");
  const bar = el("span", "pr-steps");
  bar.setAttribute("aria-hidden", "true");
  const steps = Array.from({ length: PR_STEPS }, () => el("i"));
  bar.append(...steps);
  line.append(icon("merge", "icon-sm pr-icon"), heading, status, more);
  const action = button("btn btn-sm hit pr-act");
  action.addEventListener("click", onAction);
  const text = el("div", "pr-text");
  text.append(line, bar);
  root.append(text, action);
  return { root, heading, status, more, steps, action };
}

function renderStrip(nodes: StripNodes, model: PrStripModel | null): void {
  writeHidden(nodes.root, model === null);
  if (model === null) return;
  writeAttr(nodes.root, "data-tone", model.tone);
  writeAttr(nodes.root, "aria-label", model.ariaLabel);
  writeText(nodes.heading, model.heading);
  writeText(nodes.status, model.status);
  writeText(nodes.more, model.extraCount > 0 ? `+${String(model.extraCount)}` : "");
  writeHidden(nodes.more, model.extraCount === 0);
  nodes.steps.forEach((step, index) => {
    writeClass(step, "done", index < model.step);
    writeClass(step, "now", index === model.step);
  });
  writeHidden(nodes.action, model.action === null);
  writeText(nodes.action, model.action?.label ?? "");
}

function buildQueuePill(): { readonly pill: HTMLButtonElement; readonly count: HTMLSpanElement } {
  const pill = button("chip queue-pill hit");
  pill.hidden = true;
  const full = el("span", "queue-lbl-full", "Review queue ");
  const short = el("span", "queue-lbl-short", "Queue ");
  const openParen = el("span", "queue-paren", "(");
  const count = el("span", "num");
  const closeParen = el("span", "queue-paren", ")");
  pill.append(icon("queue", "icon-sm"), full, short, openParen, count, closeParen);
  return { pill, count };
}

class PipelineController {
  readonly strip: StripNodes;
  readonly queue = buildQueuePill();
  readonly sheet: ReviewQueueSheet;
  private lastState: GameState | null = null;
  private model: PrStripModel | null = null;
  private shipped: ShippedPr | null = null;
  private shippedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly ctx: RenderContext) {
    this.strip = buildStrip(() => {
      const command: Command | undefined = this.model?.action?.command;
      if (command) ctx.dispatch(command);
    });
    this.sheet = createReviewQueueSheet(ctx);
    this.queue.pill.addEventListener("click", () => {
      this.sheet.open(this.queue.pill);
    });
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.lastState = state;
    this.recordShipped(events);
    this.render(state);
    this.sheet.update(state);
  }

  destroy(): void {
    clearTimeout(this.shippedTimer);
    this.sheet.destroy();
    this.strip.root.remove();
    this.queue.pill.remove();
  }

  private recordShipped(events: readonly DomainEvent[]): void {
    for (const event of events) {
      if (event.type !== "TicketShipped") continue;
      this.shipped = { prId: event.prId, ticketId: event.ticketId };
      clearTimeout(this.shippedTimer);
      this.shippedTimer = setTimeout(() => {
        this.shipped = null;
        if (this.lastState) this.render(this.lastState);
      }, SHIPPED_FLASH_MS);
    }
  }

  private render(state: GameState): void {
    this.model = buildPrStrip(state, this.shipped);
    renderStrip(this.strip, this.model);
    const count = state.reviewQueue.length;
    const noun = count === 1 ? "commit" : "commits";
    const free = count > 0 && isRateLimited(state) ? " Reviewing costs no tokens." : "";
    writeHidden(this.queue.pill, count === 0);
    writeText(this.queue.count, String(count));
    writeClass(this.queue.pill, "is-suggested", free !== "");
    writeAttr(
      this.queue.pill,
      "aria-label",
      `Review queue: ${String(count)} ${noun} to double-check for XP.${free}`,
    );
  }
}

/** Creates the PR strip, the Review queue pill and the Review Queue sheet. */
export function createPipelineView(ctx: RenderContext): PipelineView {
  const controller = new PipelineController(ctx);
  return {
    element: controller.strip.root,
    queuePill: controller.queue.pill,
    sheet: controller.sheet.element,
    openReviewQueue: (opener) => {
      controller.sheet.open(opener ?? controller.queue.pill);
    },
    update: (state, events) => {
      controller.update(state, events);
    },
    destroy: () => {
      controller.destroy();
    },
  };
}
