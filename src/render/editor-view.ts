/**
 * Editor view (`section.editor`), the game stage:
 *  - top slot (`.editor-top`): the PR Card (active PR, hunk blocks, payout), the Act 2-3 agent
 *    strip (Swarm mini-lanes, Thinking bubble), the V6 Ops Strip and the Squawk Ticker row;
 *  - the live hunk buffer — only the hunk under judgement plus streaming/queued heads, no history;
 *  - bottom slot (`.editor-conveyor`): the CI → Prod conveyor + Product Preview;
 *  - a feedback float overlaying the code for brief outcome notes (never pushes layout);
 *  - an optional takeover slot: event takeovers fill the editor region (CSS hides the rest);
 *  - V6 era stages (Foreman Feed, Org Map) mounted beside the buffer; `.app[data-era]` picks one in
 *    CSS, and in Era 2+ the buffer only shows as an inspector (`is-inspecting`) while a hunk is in review.
 * The dock below owns LGTM / Review; code lines are never tappable — each Review step moves the
 * active hunk's review cursor, which this view keeps scrolled into sight. Rows are pooled by key
 * and rebuilt only when their signature changes, so an idle update performs zero DOM mutations.
 */
import { assertNever } from "../core/assert";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { el, writeClass } from "./dom";
import type { AgentStripView } from "./editor-agents";
import { createAgentStrip } from "./editor-agents";
import { buildActiveHunkRow } from "./editor-active-hunk";
import type { KeyedList, RowView } from "./editor-list";
import { createKeyedList } from "./editor-list";
import type { EditorRow } from "./editor-model";
import { buildEditorRows } from "./editor-model";
import { buildQueuedRow } from "./editor-rows";
import type { PromptStageView } from "./editor-prompt-stage";
import { createPromptStage } from "./editor-prompt-stage";
import type { FeedbackFloatView } from "./editor-status";
import { createFeedbackFloat } from "./editor-status";
import { buildStreamingRow } from "./editor-streaming";
import { createPrCard } from "./pr-card-view";
import type { PrCardView } from "./pr-card-view";
import type { StatusNote } from "./review-feedback";
import { shouldFloatStatusNote, statusNoteForEvents } from "./review-feedback";
import type { RenderContext, RenderView } from "./view";

/** How long Quill stays humble after a caught bug (post-catch reply pool). */
const POST_CATCH_MS = 2500;

/** Extra chrome the composition root slots into the editor (owned and updated elsewhere). */
export interface EditorSlots {
  /** Trailing pill in the PR Card (the `Review queue (N)` button). */
  readonly ticketTrailing?: HTMLElement;
  /** Bottom slot under the code (the CI → Prod conveyor). */
  readonly conveyor?: HTMLElement;
  /** Event takeover layer that fills the editor region while an event is live. */
  readonly takeover?: HTMLElement;
  /** Era 2+ Ops Strip, under the PR Card. */
  readonly ops?: HTMLElement;
  /** Squawk Ticker row (V6 overlays element), between the top chrome and the stage. */
  readonly ticker?: HTMLElement;
  /** Era stages sharing the buffer's grid cell (Foreman Feed, Org Map). */
  readonly stages?: readonly HTMLElement[];
  /** Opens the Upgrades Tools tab when the player taps the tier strip's next-model ghost tile. */
  readonly onOpenModelsShop?: () => void;
}

/** True while the player has a hunk open in review (the Era 2+ inspector shows the buffer). */
function isInspecting(state: GameState): boolean {
  return state.editor.hunks.some((hunk) => hunk.status === "reviewing");
}

class EditorController {
  readonly element = el("section", "editor");
  private readonly host = el("ol", "hunks");
  private readonly promptStage: PromptStageView;
  private readonly prCard: PrCardView;
  private readonly float: FeedbackFloatView;
  private readonly agents: AgentStripView;
  private readonly list: KeyedList;
  private lastState: GameState | null = null;
  private activeKey: string | null = null;
  private postCatch = false;
  private catchTimer: ReturnType<typeof setTimeout> | undefined;
  private statusNote: StatusNote | null = null;
  private statusTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly ctx: RenderContext,
    slots: EditorSlots,
  ) {
    this.element.setAttribute("aria-label", "Editor");
    this.host.setAttribute("aria-label", "Hunks");
    this.prCard = createPrCard(ctx.dispatch, slots.ticketTrailing ?? null, this.element);
    this.agents = createAgentStrip(ctx.dispatch);
    this.promptStage = createPromptStage(ctx.dispatch, slots.onOpenModelsShop);
    this.float = createFeedbackFloat();
    const top = el("div", "editor-top editor-chrome");
    top.append(this.prCard.element, this.agents.element);
    if (slots.ops) top.append(slots.ops);
    if (slots.ticker) top.append(slots.ticker);
    const conveyor = el("div", "editor-conveyor");
    conveyor.append(this.float.element);
    if (slots.conveyor) conveyor.append(slots.conveyor);
    this.element.append(top, this.host, ...(slots.stages ?? []));
    this.element.append(this.promptStage.element, conveyor);
    if (slots.takeover) this.element.append(slots.takeover);
    this.list = createKeyedList(this.host, (row) => this.buildRow(row));
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.lastState = state;
    if (events.some((event) => event.type === "BugCaught" && event.source !== "queue")) {
      this.markPostCatch();
    }
    const status = statusNoteForEvents(events, state);
    if (status && shouldFloatStatusNote(status, events)) this.showStatusNote(status);
    this.prCard.update(state, events);
    this.render(state);
    if (events.some((event) => event.type === "ReviewLineChecked")) this.revealScanLine();
  }

  destroy(): void {
    clearTimeout(this.catchTimer);
    clearTimeout(this.statusTimer);
    this.promptStage.destroy();
    this.prCard.destroy();
    this.list.clear();
    this.element.remove();
  }

  private render(state: GameState): void {
    const prefs = this.ctx.prefs();
    const options = {
      reducedMotion: prefs.reducedMotion,
      isPostCatch: this.postCatch,
      uncensored: prefs.uncensoredChat === true,
    };
    const rows = buildEditorRows(state, options);
    writeClass(this.host, "is-inspecting", isInspecting(state));
    this.agents.update(state);
    this.promptStage.update(state, rows.length === 0, options);
    this.float.update(this.statusNote);
    if (this.list.sync(rows)) this.revealActive(rows);
  }

  /** Keeps the review cursor in sight as each Review tap steps it down a long hunk. */
  private revealScanLine(): void {
    const line = this.host.querySelector('.hunk.is-active [data-scanning-line="true"]');
    const behavior = this.ctx.prefs().reducedMotion ? "auto" : "smooth";
    line?.scrollIntoView({ block: "nearest", behavior });
  }

  private rerender(): void {
    if (this.lastState) this.render(this.lastState);
  }

  private markPostCatch(): void {
    this.postCatch = true;
    clearTimeout(this.catchTimer);
    this.catchTimer = setTimeout(() => {
      this.postCatch = false;
    }, POST_CATCH_MS);
  }

  private showStatusNote(note: StatusNote): void {
    this.statusNote = note;
    clearTimeout(this.statusTimer);
    this.statusTimer = setTimeout(() => {
      this.statusNote = null;
      this.rerender();
    }, note.durationMs);
  }

  private revealActive(rows: readonly EditorRow[]): void {
    const key = rows.find((row) => row.kind === "active")?.key ?? null;
    if (key === this.activeKey) return;
    this.activeKey = key;
    const view = key === null ? undefined : this.list.get(key);
    const behavior = this.ctx.prefs().reducedMotion ? "auto" : "smooth";
    view?.element.scrollIntoView({ block: "nearest", behavior });
  }

  private buildRow(row: EditorRow): RowView {
    switch (row.kind) {
      case "active":
        return buildActiveHunkRow(row);
      case "streaming":
        return buildStreamingRow(row);
      case "queued":
        return buildQueuedRow(row);
      default:
        return assertNever(row);
    }
  }
}

/** Creates the editor view: top PR slot, pooled live hunk buffer, bottom conveyor slot, float. */
export function createEditorView(ctx: RenderContext, slots: EditorSlots = {}): RenderView {
  const controller = new EditorController(ctx, slots);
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
