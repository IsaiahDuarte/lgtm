/**
 * Editor view (`section.editor`): tab strip + the virtualized hunk buffer. Rows are pooled by key and
 * rebuilt only when their signature changes, so an idle update performs zero DOM mutations.
 */
import { assertNever } from "../core/assert";
import type { EditorHunk } from "../core/domain-types";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { el, writeClass, writeStyle } from "./dom";
import type { ActiveHunkActions } from "./editor-active-hunk";
import { buildActiveHunkRow } from "./editor-active-hunk";
import {
  DEFAULT_ROOT_FONT_PX,
  DEFAULT_SWIPE_COMMIT_PX,
  parseCssLengthPx,
} from "./editor-gesture-math";
import { attachEditorShortcuts } from "./editor-keyboard";
import type { KeyedList, RowView } from "./editor-list";
import { createKeyedList } from "./editor-list";
import type { EditorNote, EditorRow } from "./editor-model";
import { GHOST_SWIPE_TIP_ID, buildEditorRows } from "./editor-model";
import {
  buildCommitActionRow,
  buildCommitRow,
  buildNoteRow,
  buildQueuedRow,
  buildSummaryRow,
} from "./editor-rows";
import { buildStreamingRow } from "./editor-streaming";
import type { TabStripView } from "./editor-tabstrip";
import { createTabStrip } from "./editor-tabstrip";
import { findActiveHunk } from "./hunk-meta";
import type { RenderContext, RenderView } from "./view";

/** How long the Eagle Eye / clean-review note stays inline. */
const NOTE_VISIBLE_MS = 2500;

function readCommitDistancePx(): number {
  const styles = getComputedStyle(document.documentElement);
  const rootFontPx = Number.parseFloat(styles.fontSize);
  const fontPx = Number.isFinite(rootFontPx) && rootFontPx > 0 ? rootFontPx : DEFAULT_ROOT_FONT_PX;
  const token = styles.getPropertyValue("--swipe-commit-distance");
  return parseCssLengthPx(token, fontPx, DEFAULT_SWIPE_COMMIT_PX);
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

class EditorController {
  readonly element = el("section", "editor");
  private readonly host = el("ol", "hunks");
  private readonly tabStrip: TabStripView;
  private readonly list: KeyedList;
  private readonly actions: ActiveHunkActions;
  private readonly detachShortcuts: () => void;
  private lastState: GameState | null = null;
  private activeHunk: EditorHunk | undefined;
  private activeKey: string | null = null;
  private note: EditorNote | null = null;
  private noteTimer: ReturnType<typeof setTimeout> | undefined;
  private isGhostTipVisible = false;
  private isGhostTipDismissed = false;

  constructor(private readonly ctx: RenderContext) {
    this.element.setAttribute("aria-label", "Editor");
    this.host.setAttribute("aria-label", "Hunks");
    this.tabStrip = createTabStrip(ctx.dispatch);
    this.element.append(this.tabStrip.element, this.host);
    this.actions = this.createActions(readCommitDistancePx());
    this.list = createKeyedList(this.host, (row) => this.buildRow(row));
    this.detachShortcuts = attachEditorShortcuts({
      activeHunk: () => this.activeHunk,
      accept: this.actions.accept,
      startReview: this.actions.startReview,
      markClean: this.actions.markClean,
    });
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.lastState = state;
    for (const event of events) {
      const note = noteFromEvent(event);
      if (note) this.showNote(note);
    }
    this.render(state);
  }

  destroy(): void {
    clearTimeout(this.noteTimer);
    this.detachShortcuts();
    this.list.clear();
    this.element.remove();
  }

  private createActions(commitDistancePx: number): ActiveHunkActions {
    const { dispatch } = this.ctx;
    return {
      commitDistancePx,
      accept: (hunkId) => {
        dispatch({ type: "AcceptHunk", hunkId });
        if (this.isGhostTipVisible) this.dismissGhostTip();
      },
      startReview: (hunkId) => {
        dispatch({ type: "StartReviewHunk", hunkId });
      },
      skim: (hunkId) => {
        dispatch({ type: "SkimHunk", hunkId });
      },
      tapLine: (hunkId, lineIndex) => {
        dispatch({ type: "ReviewTapLine", hunkId, lineIndex });
      },
      markClean: (hunkId) => {
        dispatch({ type: "ReviewMarkClean", hunkId });
      },
      dismissGhostTip: () => {
        this.dismissGhostTip();
      },
    };
  }

  private render(state: GameState): void {
    const rows = buildEditorRows(state, {
      note: this.note,
      ghostTipDismissed: this.isGhostTipDismissed,
    });
    this.activeHunk = findActiveHunk(state.editor.hunks);
    this.isGhostTipVisible = rows.some((row) => row.kind === "active" && row.showsGhostTip);
    this.tabStrip.update(state, this.activeHunk);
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

  private dismissGhostTip(): void {
    if (this.isGhostTipDismissed) return;
    this.isGhostTipDismissed = true;
    this.ctx.dispatch({ type: "DismissTip", tipId: GHOST_SWIPE_TIP_ID });
    this.rerender();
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
      case "commit-action":
        return buildCommitActionRow(row, this.ctx.dispatch);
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

/** Creates the editor view: tab strip, pooled hunk buffer, gestures, shortcuts and review feedback. */
export function createEditorView(ctx: RenderContext): RenderView {
  const controller = new EditorController(ctx);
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
