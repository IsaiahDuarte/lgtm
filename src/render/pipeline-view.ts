/**
 * Pipeline strip view (`section.pipeline`): four stage columns (CI → Review → Merge → Prod), the
 * sprint progress + Open PR / Review Queue bar underneath, and the modal Review Queue sheet.
 * Every update runs guarded writes only; a brief "✓ Shipped" flash appears in Prod after a ship.
 */
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { el } from "./dom";
import {
  STAGE_COLUMNS,
  buildStageColumns,
  describePr,
  describeShipped,
  pickActionPrId,
} from "./pipeline-model";
import { createSprintBar, renderSprintActions, renderSprintBar } from "./pipeline-sprint";
import type { SprintBar } from "./pipeline-sprint";
import { createStageColumn, renderStageColumn } from "./pipeline-stage";
import type { StageColumn } from "./pipeline-stage";
import { buildSprintModel, canOpenPullRequest, isRateLimited } from "./pipeline-status-model";
import { createReviewQueueSheet } from "./review-queue-sheet";
import type { ReviewQueueSheet } from "./review-queue-sheet";
import type { RenderContext, RenderView } from "./view";

/** How long a shipped PR flashes "✓ Shipped" in an otherwise empty Prod column. */
const SHIPPED_FLASH_MS = 2200;

/** Pipeline view contract; exposes `openReviewQueue` for keyboard shortcuts or external triggers. */
export interface PipelineView extends RenderView {
  openReviewQueue(opener?: HTMLElement | null): void;
}

class PipelineController {
  readonly element = el("section", "pipeline");
  private readonly columns: readonly StageColumn[];
  private readonly sprintBar: SprintBar;
  private readonly sheet: ReviewQueueSheet;
  private lastState: GameState | null = null;
  private shippedPrId: string | null = null;
  private shippedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly ctx: RenderContext) {
    this.element.setAttribute("aria-label", "Pipeline");
    const stages = el("ol", "stages");
    this.columns = STAGE_COLUMNS.map((def) =>
      createStageColumn(def, (command) => {
        ctx.dispatch(command);
      }),
    );
    stages.append(...this.columns.map((column) => column.element));
    this.sprintBar = createSprintBar();
    this.sheet = createReviewQueueSheet(ctx);
    this.bindSprintActions();
    this.element.append(stages, this.sprintBar.element, this.sheet.element);
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.lastState = state;
    this.recordShippedEvent(events);
    this.render(state);
    this.sheet.update(state);
  }

  openReviewQueue(opener: HTMLElement | null = null): void {
    this.sheet.open(opener ?? this.sprintBar.queueButton);
  }

  destroy(): void {
    clearTimeout(this.shippedTimer);
    this.sheet.destroy();
    this.element.remove();
  }

  private bindSprintActions(): void {
    this.sprintBar.openPrButton.addEventListener("click", () => {
      this.ctx.dispatch({ type: "OpenPullRequest" });
    });
    this.sprintBar.queueButton.addEventListener("click", () => {
      this.sheet.open(this.sprintBar.queueButton);
    });
  }

  private recordShippedEvent(events: readonly DomainEvent[]): void {
    for (const event of events) {
      if (event.type !== "TicketShipped") continue;
      this.shippedPrId = event.prId;
      clearTimeout(this.shippedTimer);
      this.shippedTimer = setTimeout(() => {
        this.shippedPrId = null;
        if (this.lastState) this.renderStages(this.lastState);
      }, SHIPPED_FLASH_MS);
    }
  }

  private render(state: GameState): void {
    this.renderStages(state);
    renderSprintBar(this.sprintBar, buildSprintModel(state.sprint));
    const canOpen = canOpenPullRequest(state);
    const queueCount = state.reviewQueue.length;
    const isSuggested = queueCount > 0 && isRateLimited(state);
    renderSprintActions(this.sprintBar, canOpen, queueCount, isSuggested);
  }

  private renderStages(state: GameState): void {
    const models = buildStageColumns(state.pipeline.pullRequests);
    const actionPrId = pickActionPrId(state.pipeline.pullRequests);
    models.forEach((model, index) => {
      const column = this.columns[index];
      if (!column) return;
      const display = this.displayForColumn(model.column.id, model.lead, actionPrId);
      renderStageColumn(column, display, model.extraCount, model.column.ariaName);
    });
  }

  private displayForColumn(
    columnId: string,
    lead: GameState["pipeline"]["pullRequests"][number] | null,
    actionPrId: string | null,
  ) {
    if (lead !== null) return describePr(lead, lead.id === actionPrId);
    if (columnId === "prod" && this.shippedPrId !== null) {
      return describeShipped(this.shippedPrId);
    }
    return null;
  }
}

/** Creates the pipeline strip view + Review Queue modal sheet. */
export function createPipelineView(ctx: RenderContext): PipelineView {
  const controller = new PipelineController(ctx);
  return {
    element: controller.element,
    openReviewQueue: (opener) => {
      controller.openReviewQueue(opener);
    },
    update: (state, events) => {
      controller.update(state, events);
    },
    destroy: () => {
      controller.destroy();
    },
  };
}
