/**
 * Editor view (`section.editor`): active PR progress header + 1-line status strip + the virtualized
 * hunk buffer (with a compact 3-step starter card at second zero). The dock below owns LGTM / AI
 * Review; the active hunk's lines are tappable (Eagle Eye). Rows are pooled by key and rebuilt only
 * when their signature changes, so an idle update performs zero DOM mutations.
 */
import { assertNever } from "../core/assert";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { el, icon, writeAttr, writeClass, writeHidden, writeStyle } from "./dom";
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
import type { StatusNote } from "./review-feedback";
import { statusNoteForEvents } from "./review-feedback";
import type { RenderContext, RenderView } from "./view";

/** How long the Eagle Eye / clean-review note stays inline. */
const NOTE_VISIBLE_MS = 2500;
/** How long a tapped clean line shows its calm "looks fine" state. */
const LINE_MISS_MS = 700;

function buildStarterStep(num: string, title: string, detail: string): HTMLLIElement {
  const item = el("li", "starter-step");
  const copy = el("span", "starter-copy");
  copy.append(el("strong", "starter-step-title", title), el("span", "starter-step-sub", detail));
  item.append(el("span", "starter-num num", num), copy);
  return item;
}

function buildEmptyState(): HTMLDivElement {
  const empty = el("div", "editor-empty");
  empty.setAttribute("aria-hidden", "true");
  const card = el("div", "starter-card");
  const head = el("div", "starter-head");
  const glyph = el("span", "empty-glyph");
  glyph.append(icon("prompt"));
  head.append(glyph, el("p", "empty-title", "Ready to ship your first PR"));
  const steps = el("ol", "starter-steps");
  steps.append(
    buildStarterStep("1", "Prompt AI", "Streams a TypeScript diff into the editor"),
    buildStarterStep("2", "LGTM or AI Review", "Ship fast (+$) or catch bugs (+XP)"),
    buildStarterStep("3", "Ship PR", "Merge to earn users & $/min"),
  );
  card.append(head, steps);
  empty.append(card);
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
  /** Hunk the dock's AI Review scan is reading (its card gets `data-scanning="true"`). */
  readonly scanningHunkId?: () => string | null;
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
  private statusNote: StatusNote | null = null;
  private statusTimer: ReturnType<typeof setTimeout> | undefined;
  private missTimer: ReturnType<typeof setTimeout> | undefined;
  private missLine: Element | null = null;
  private readonly scanningHunkId: () => string | null;

  constructor(
    private readonly ctx: RenderContext,
    slots: EditorSlots,
  ) {
    this.scanningHunkId = slots.scanningHunkId ?? (() => null);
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
    }
    const status = statusNoteForEvents(events, state);
    if (status) this.showStatusNote(status);
    this.render(state);
    const miss = events.find((event) => event.type === "ReviewLineMiss");
    if (miss) this.flashLineMiss(miss.lineIndex);
  }

  destroy(): void {
    clearTimeout(this.noteTimer);
    clearTimeout(this.statusTimer);
    clearTimeout(this.missTimer);
    this.list.clear();
    this.element.remove();
  }

  private render(state: GameState): void {
    const rows = buildEditorRows(state, {
      note: this.note,
      reducedMotion: this.ctx.prefs().reducedMotion,
      isPostCatch: this.note?.kind === "caught",
    });
    this.tabStrip.update(state);
    this.agents.update(state);
    this.status.update(state, this.statusNote);
    writeHidden(this.empty, rows.length > 0);
    if (this.list.sync(rows)) this.revealActive(rows);
    this.markScanning(rows);
  }

  /** Guarded write of `data-scanning` on the active card while the dock's AI Review scan runs. */
  private markScanning(rows: readonly EditorRow[]): void {
    const active = rows.find((row) => row.kind === "active");
    if (active?.kind !== "active") return;
    const element = this.list.get(active.key)?.element;
    if (!element) return;
    const isScanning = this.scanningHunkId() === active.hunk.id;
    writeAttr(element, "data-scanning", isScanning ? "true" : null);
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

  private showNote(note: EditorNote): void {
    this.note = note;
    clearTimeout(this.noteTimer);
    this.noteTimer = setTimeout(() => {
      this.note = null;
      this.rerender();
    }, NOTE_VISIBLE_MS);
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
