/**
 * Editor view (`section.editor`): ticket progress header + 1-line status strip + the virtualized hunk
 * buffer (with a calm empty state). The dock below owns every core-loop click. Rows are pooled by key and
 * rebuilt only when their signature changes, so an idle update performs zero DOM mutations.
 */
import { assertNever } from "../core/assert";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { el, icon, writeClass, writeHidden, writeStyle } from "./dom";
import type { AgentStripView } from "./editor-agents";
import { createAgentStrip } from "./editor-agents";
import type { ActiveHunkActions } from "./editor-active-hunk";
import { buildActiveHunkRow } from "./editor-active-hunk";
import type { KeyedList, RowView } from "./editor-list";
import { createKeyedList } from "./editor-list";
import type { EditorNote, EditorRow } from "./editor-model";
import { buildEditorRows } from "./editor-model";
import { buildCommitRow, buildNoteRow, buildQueuedRow, buildSummaryRow } from "./editor-rows";
import type { StatusStripView } from "./editor-status";
import { createStatusStrip } from "./editor-status";
import { buildStreamingRow } from "./editor-streaming";
import type { TabStripView } from "./editor-tabstrip";
import { createTabStrip } from "./editor-tabstrip";
import { shipCue } from "./objective-model";
import type { RenderContext, RenderView } from "./view";

/** How long the Eagle Eye / clean-review note stays inline. */
const NOTE_VISIBLE_MS = 2500;
/** How long the status strip celebrates a ship (users gained, income now) before the next cue. */
const SHIP_NOTE_MS = 5000;

function buildEmptyState(): HTMLDivElement {
  const empty = el("div", "editor-empty");
  empty.setAttribute("aria-hidden", "true");
  const glyph = el("span", "empty-glyph");
  glyph.append(icon("prompt"));
  empty.append(
    glyph,
    el("p", "empty-title", "No code yet"),
    el("p", "empty-sub", "Tap Prompt Code below and the AI writes it here."),
  );
  return empty;
}

function noteFromEvent(event: DomainEvent): EditorNote | null {
  if (event.type === "BugCaught" && event.source !== "queue") {
    const { hunkId, bugType, source, xpEarned } = event;
    return { kind: "caught", hunkId, bugType, source, xpEarned };
  }
  if (event.type === "ReviewCompletedClean") {
    return { kind: "clean", hunkId: event.hunkId, xpEarned: event.xpEarned };
  }
  return null;
}

/** Extra chrome the composition root slots into the editor (owned and updated elsewhere). */
export interface EditorSlots {
  /** Trailing pill in the ticket bar (the `Review queue (N)` button). */
  readonly ticketTrailing?: HTMLElement;
  /** Row between the ticket bar and the code (the PR Progress Strip). */
  readonly belowTicket?: HTMLElement;
}

class EditorController {
  readonly element = el("section", "editor");
  private readonly host = el("ol", "hunks");
  private readonly tabStrip: TabStripView;
  private readonly status: StatusStripView;
  private readonly agents: AgentStripView;
  private readonly empty = buildEmptyState();
  private readonly list: KeyedList;
  private readonly actions: ActiveHunkActions;
  private lastState: GameState | null = null;
  private activeKey: string | null = null;
  private note: EditorNote | null = null;
  private noteTimer: ReturnType<typeof setTimeout> | undefined;
  private shipNote: string | null = null;
  private shipTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly ctx: RenderContext,
    slots: EditorSlots,
  ) {
    this.element.setAttribute("aria-label", "Editor");
    this.host.setAttribute("aria-label", "Hunks");
    this.tabStrip = createTabStrip(ctx.dispatch, slots.ticketTrailing ?? null);
    this.agents = createAgentStrip(ctx.dispatch);
    this.status = createStatusStrip(this.agents.element);
    const chrome = el("div", "editor-chrome");
    chrome.append(this.tabStrip.element);
    if (slots.belowTicket) chrome.append(slots.belowTicket);
    chrome.append(this.status.element);
    this.element.append(chrome, this.host, this.empty);
    this.actions = {
      tapLine: (hunkId, lineIndex) => {
        ctx.dispatch({ type: "ReviewTapLine", hunkId, lineIndex });
      },
    };
    this.list = createKeyedList(this.host, (row) => this.buildRow(row));
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.lastState = state;
    for (const event of events) {
      const note = noteFromEvent(event);
      if (note) this.showNote(note);
      if (event.type === "TicketShipped") {
        const { ticketId, usersGained, escapedBugCount } = event;
        this.showShipNote(
          shipCue(ticketId, usersGained, escapedBugCount, state.product.dollarsPerSec),
        );
      }
    }
    this.render(state);
  }

  destroy(): void {
    clearTimeout(this.noteTimer);
    clearTimeout(this.shipTimer);
    this.list.clear();
    this.element.remove();
  }

  private render(state: GameState): void {
    const rows = buildEditorRows(state, { note: this.note });
    this.tabStrip.update(state);
    this.agents.update(state);
    this.status.update(state, this.shipNote);
    writeHidden(this.empty, rows.length > 0);
    if (this.list.sync(rows)) this.revealActive(rows);
  }

  private rerender(): void {
    if (this.lastState) this.render(this.lastState);
  }

  private showNote(note: EditorNote): void {
    this.note = note;
    clearTimeout(this.noteTimer);
    this.noteTimer = setTimeout(() => {
      this.note = null;
      this.rerender();
    }, NOTE_VISIBLE_MS);
  }

  private showShipNote(text: string): void {
    this.shipNote = text;
    clearTimeout(this.shipTimer);
    this.shipTimer = setTimeout(() => {
      this.shipNote = null;
      this.rerender();
    }, SHIP_NOTE_MS);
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
      case "summary":
        return this.settle(buildSummaryRow(row), row.hunk.id);
      case "commit":
        return buildCommitRow(row);
      case "active":
        return buildActiveHunkRow(row, this.actions);
      case "streaming":
        return buildStreamingRow(row);
      case "queued":
        return buildQueuedRow(row);
      case "note":
        return buildNoteRow(row);
      default:
        return assertNever(row);
    }
  }

  /** Accept "settle": the summary row grows from the old active hunk height (CSS keyframes). */
  private settle(view: RowView, hunkId: string): RowView {
    const previous = this.list.get(`a:${hunkId}`);
    if (!previous?.element.isConnected || this.ctx.prefs().reducedMotion) return view;
    const { element } = view;
    writeStyle(element, "--settle-from", `${String(previous.element.offsetHeight)}px`);
    writeClass(element, "is-settling", true);
    element.addEventListener(
      "animationend",
      () => {
        writeClass(element, "is-settling", false);
      },
      { once: true },
    );
    return view;
  }
}

/** Creates the editor view: ticket header, status strip, pooled hunk buffer and review feedback. */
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
