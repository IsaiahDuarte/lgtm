/**
 * Editor view (`section.editor`), the game stage:
 *  - top slot (`.editor-top`): the PR Card (active PR, hunk blocks, payout) and the Act 2-3 agent
 *    strip (Swarm mini-lanes, Thinking bubble);
 *  - the live hunk buffer — only the hunk under judgement plus streaming/queued heads, no history;
 *  - bottom slot (`.editor-conveyor`): the CI → Prod conveyor + Product Preview;
 *  - a feedback float overlaying the code for brief outcome notes (never pushes layout);
 *  - an optional takeover slot: event takeovers fill the editor region (CSS hides the rest).
 * The dock below owns LGTM / Review; the active hunk's lines are tappable. Rows are pooled by key
 * and rebuilt only when their signature changes, so an idle update performs zero DOM mutations.
 */
import { assertNever } from "../core/assert";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { el } from "./dom";
import type { AgentStripView } from "./editor-agents";
import { createAgentStrip } from "./editor-agents";
import type { ActiveHunkActions } from "./editor-active-hunk";
import { buildActiveHunkRow } from "./editor-active-hunk";
import type { KeyedList, RowView } from "./editor-list";
import { createKeyedList } from "./editor-list";
import type { EditorRow } from "./editor-model";
import { buildEditorRows } from "./editor-model";
import { buildQueuedRow } from "./editor-rows";
import type { FeedbackFloatView } from "./editor-status";
import { createFeedbackFloat } from "./editor-status";
import { buildStreamingRow } from "./editor-streaming";
import { createPrCard } from "./pr-card-view";
import type { PrCardView } from "./pr-card-view";
import type { StatusNote } from "./review-feedback";
import { statusNoteForEvents } from "./review-feedback";
import type { RenderContext, RenderView } from "./view";

/** How long Quill stays humble after a caught bug (post-catch reply pool). */
const POST_CATCH_MS = 2500;
/** How long a tapped clean line shows its calm "looks fine" state. */
const LINE_MISS_MS = 700;

/** Extra chrome the composition root slots into the editor (owned and updated elsewhere). */
export interface EditorSlots {
  /** Trailing pill in the PR Card (the `Review queue (N)` button). */
  readonly ticketTrailing?: HTMLElement;
  /** Bottom slot under the code (the CI → Prod conveyor). */
  readonly conveyor?: HTMLElement;
  /** Event takeover layer that fills the editor region while an event is live. */
  readonly takeover?: HTMLElement;
}

class EditorController {
  readonly element = el("section", "editor");
  private readonly host = el("ol", "hunks");
  private readonly prCard: PrCardView;
  private readonly float: FeedbackFloatView;
  private readonly agents: AgentStripView;
  private readonly list: KeyedList;
  private readonly actions: ActiveHunkActions;
  private lastState: GameState | null = null;
  private activeKey: string | null = null;
  private postCatch = false;
  private catchTimer: ReturnType<typeof setTimeout> | undefined;
  private statusNote: StatusNote | null = null;
  private statusTimer: ReturnType<typeof setTimeout> | undefined;
  private missTimer: ReturnType<typeof setTimeout> | undefined;
  private missLine: Element | null = null;

  constructor(
    private readonly ctx: RenderContext,
    slots: EditorSlots,
  ) {
    this.element.setAttribute("aria-label", "Editor");
    this.host.setAttribute("aria-label", "Hunks");
    this.prCard = createPrCard(ctx.dispatch, slots.ticketTrailing ?? null);
    this.agents = createAgentStrip(ctx.dispatch);
    this.float = createFeedbackFloat();
    const top = el("div", "editor-top editor-chrome");
    top.append(this.prCard.element, this.agents.element);
    const conveyor = el("div", "editor-conveyor");
    if (slots.conveyor) conveyor.append(slots.conveyor);
    this.element.append(top, this.host, conveyor, this.float.element);
    if (slots.takeover) this.element.append(slots.takeover);
    this.actions = {
      tapLine: (hunkId, lineIndex) => {
        ctx.dispatch({ type: "ReviewTapLine", hunkId, lineIndex });
      },
    };
    this.list = createKeyedList(this.host, (row) => this.buildRow(row));
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.lastState = state;
    if (events.some((event) => event.type === "BugCaught" && event.source !== "queue")) {
      this.markPostCatch();
    }
    const status = statusNoteForEvents(events, state);
    if (status) this.showStatusNote(status);
    this.prCard.update(state, events);
    this.render(state);
    const miss = events.find((event) => event.type === "ReviewLineMiss");
    if (miss) this.flashLineMiss(miss.lineIndex);
  }

  destroy(): void {
    clearTimeout(this.catchTimer);
    clearTimeout(this.statusTimer);
    clearTimeout(this.missTimer);
    this.prCard.destroy();
    this.list.clear();
    this.element.remove();
  }

  private render(state: GameState): void {
    const rows = buildEditorRows(state, {
      reducedMotion: this.ctx.prefs().reducedMotion,
      isPostCatch: this.postCatch,
    });
    this.agents.update(state);
    this.float.update(this.statusNote);
    if (this.list.sync(rows)) this.revealActive(rows);
  }

  /** A tapped line that held no spottable bug gets a calm, brief "looks fine" state. */
  private flashLineMiss(lineIndex: number): void {
    const selector = `.hunk.is-active button.ln[data-line="${String(lineIndex)}"]`;
    const line = this.host.querySelector(selector);
    this.missLine?.classList.remove("is-miss");
    clearTimeout(this.missTimer);
    this.missLine = line;
    if (!line) return;
    line.classList.add("is-miss");
    this.missTimer = setTimeout(() => {
      line.classList.remove("is-miss");
      this.missLine = null;
    }, LINE_MISS_MS);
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
        return buildActiveHunkRow(row, this.actions);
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
