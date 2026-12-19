/**
 * Pipeline view: the CI → Prod conveyor at the bottom of the editor, plus the compact
 * `Review queue (N)` / `Queue N` pill (mounted in the PR Card) and its modal sheet. The conveyor
 * shows only while a PR is in flight or briefly after it ships; Act 1 second 0 shows nothing.
 */
import type { DomainEvent } from "../core/events";
import { selectAct1AutomationView } from "../core/selectors/v9-selectors";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeClass, writeHidden, writeText } from "./dom";
import { createConveyor } from "./conveyor-view";
import type { ConveyorView } from "./conveyor-view";
import { isRateLimited } from "./pipeline-status-model";
import type { ShippedPr } from "./pr-strip-model";
import { createReviewQueueSheet } from "./review-queue-sheet";
import type { ReviewQueueSheet } from "./review-queue-sheet";
import { attachBatchSkimHold } from "./v9-batch-skim";
import type { BatchSkimHoldController } from "./v9-batch-skim";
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
  readonly conveyor: ConveyorView;
  private readonly skimHold: BatchSkimHoldController;
  private skimUnlocked = false;
  private lastState: GameState | null = null;
  private shipped: ShippedPr | null = null;
  private shippedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(ctx: RenderContext, options: PipelineViewOptions) {
    this.conveyor = createConveyor(
      ctx.dispatch,
      options.rateTarget ?? (() => null),
      () => ctx.prefs().reducedMotion,
    );
    this.sheet = createReviewQueueSheet(ctx);
    this.skimHold = attachBatchSkimHold(this.queue.pill, {
      onTap: () => {
        this.sheet.open(this.queue.pill);
      },
      onSkim: () => {
        ctx.dispatch({ type: "BatchSkimBoilerplate" });
      },
      isUnlocked: () => this.skimUnlocked,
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
    this.skimHold.destroy();
    this.sheet.destroy();
    this.conveyor.destroy();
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
    this.conveyor.update(state, events, this.shipped);
    const inFlight = state.pipeline.pullRequests.length > 0 || this.shipped !== null;
    writeHidden(this.conveyor.element, !inFlight);
    this.renderQueuePill(state);
  }

  private renderQueuePill(state: GameState): void {
    const count = state.reviewQueue.length;
    const noun = count === 1 ? "commit" : "commits";
    const free = count > 0 && isRateLimited(state) ? " Reviewing costs no tokens." : "";
    const auto = selectAct1AutomationView(state);
    this.skimUnlocked = auto.batchSkimUnlocked;
    this.skimHold.sync(auto.batchSkimUnlocked);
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

/** Creates the conveyor, the Review queue pill, and the Review Queue sheet. */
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
