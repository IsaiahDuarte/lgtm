/**
 * Pipeline view: the CI → Prod conveyor at the bottom of the editor (with the Product Preview at its
 * right end), plus the compact `Review queue (N)` / `Queue N` pill (mounted in the PR Card) and its
 * modal sheet. The conveyor shows while a PR is in flight, briefly after it ships, and whenever the
 * live product has shipped features (so the preview has a home); Act 1 second 0 shows nothing.
 */
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeClass, writeHidden, writeText } from "./dom";
import { createConveyor } from "./conveyor-view";
import type { ConveyorView } from "./conveyor-view";
import { isRateLimited } from "./pipeline-status-model";
import type { ShippedPr } from "./pr-strip-model";
import { createProductPreview } from "./product-preview-view";
import type { ProductPreviewView } from "./product-preview-view";
import { createReviewQueueSheet } from "./review-queue-sheet";
import type { ReviewQueueSheet } from "./review-queue-sheet";
import type { RenderContext, RenderView } from "./view";

/** How long a shipped PR stays parked at Prod. */
const SHIPPED_FLASH_MS = 2600;

/** Pipeline view: `element` = the conveyor; mount `queuePill` in the PR Card, `sheet` at the root. */
export interface PipelineView extends RenderView {
  readonly queuePill: HTMLButtonElement;
  readonly sheet: HTMLElement;
  openReviewQueue(opener?: HTMLElement | null): void;
}

export interface PipelineViewOptions {
  /** The header `$/min` element the ship burst flies toward. */
  readonly rateTarget?: () => Element | null;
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
  readonly queue = buildQueuePill();
  readonly sheet: ReviewQueueSheet;
  readonly preview: ProductPreviewView = createProductPreview();
  readonly conveyor: ConveyorView;
  private lastState: GameState | null = null;
  private shipped: ShippedPr | null = null;
  private shippedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(ctx: RenderContext, options: PipelineViewOptions) {
    this.conveyor = createConveyor(
      ctx.dispatch,
      this.preview.element,
      options.rateTarget ?? (() => null),
    );
    this.sheet = createReviewQueueSheet(ctx);
    this.queue.pill.addEventListener("click", () => {
      this.sheet.open(this.queue.pill);
    });
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.lastState = state;
    this.recordShipped(events);
    this.render(state, events);
    this.sheet.update(state);
  }

  destroy(): void {
    clearTimeout(this.shippedTimer);
    this.sheet.destroy();
    this.conveyor.destroy();
    this.preview.destroy();
    this.queue.pill.remove();
  }

  private recordShipped(events: readonly DomainEvent[]): void {
    for (const event of events) {
      if (event.type !== "TicketShipped") continue;
      this.shipped = { prId: event.prId, ticketId: event.ticketId };
      clearTimeout(this.shippedTimer);
      this.shippedTimer = setTimeout(() => {
        this.shipped = null;
        if (this.lastState) this.render(this.lastState, []);
      }, SHIPPED_FLASH_MS);
    }
  }

  private render(state: GameState, events: readonly DomainEvent[]): void {
    this.preview.update(state, events);
    this.conveyor.update(state, events, this.shipped);
    const hasFeatures = !this.preview.element.hidden;
    const inFlight = state.pipeline.pullRequests.length > 0 || this.shipped !== null;
    writeHidden(this.conveyor.element, !inFlight && !hasFeatures);
    this.renderQueuePill(state);
  }

  private renderQueuePill(state: GameState): void {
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

/** Creates the conveyor (+ Product Preview), the Review queue pill and the Review Queue sheet. */
export function createPipelineView(
  ctx: RenderContext,
  options: PipelineViewOptions = {},
): PipelineView {
  const controller = new PipelineController(ctx, options);
  return {
    element: controller.conveyor.element,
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
