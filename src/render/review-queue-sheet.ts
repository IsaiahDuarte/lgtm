/**
 * Review Queue bottom sheet: a modal `<dialog class="drawer sheet">` listing commits that were
 * LGTM'd without review. Picking a line sends `ReviewQueuedHunk { itemId, lineIndex }`; "Looks clean"
 * sends `lineIndex: null`. Rows are keyed by item id and only re-ordered when the id list changes.
 */
import type { QueuedReviewItem } from "../core/domain-types";
import type { GameState } from "../core/state";
import { button, el, icon, srOnly, writeHidden, writeText } from "./dom";
import { createQueueRow } from "./pipeline-queue-row";
import type { QueueRow, QueueRowHandlers } from "./pipeline-queue-row";
import { isRateLimited, limitCountdownText } from "./pipeline-status-model";
import type { RenderContext } from "./view";

export interface ReviewQueueSheet {
  readonly element: HTMLDialogElement;
  /** Opens the sheet modally; focus returns to `opener` when it closes. */
  open(opener: HTMLElement | null): void;
  update(state: GameState): void;
  destroy(): void;
}

interface SheetNodes {
  readonly dialog: HTMLDialogElement;
  readonly badge: HTMLSpanElement;
  readonly badgeSr: HTMLSpanElement;
  readonly close: HTMLButtonElement;
  readonly limitRow: HTMLParagraphElement;
  readonly limitCountdown: HTMLSpanElement;
  readonly list: HTMLUListElement;
}

/** Render-local controller state (never GameState). */
interface Sheet {
  readonly ctx: RenderContext;
  readonly nodes: SheetNodes;
  readonly rows: Map<string, QueueRow>;
  signature: string;
  expandedId: string | null;
  opener: HTMLElement | null;
  lastState: GameState | null;
}

const BADGE_CAP = 99;
let sheetSeq = 0;

function formatBadgeCount(count: number): string {
  return count > BADGE_CAP ? `${String(BADGE_CAP)}+` : String(Math.max(0, count));
}

function buildHead(
  titleId: string,
  badge: HTMLSpanElement,
  badgeSr: HTMLSpanElement,
  close: HTMLButtonElement,
): HTMLElement {
  const head = el("div", "drawer-head");
  const title = el("h2", "", "Review Queue");
  title.id = titleId;
  title.append(badgeSr);
  badge.setAttribute("aria-hidden", "true");
  close.setAttribute("aria-label", "Close Review Queue");
  close.append(icon("x"));
  head.append(icon("queue"), title, badge, el("span", "spacer"), close);
  return head;
}

function buildFoot(): HTMLParagraphElement {
  const foot = el("p", "drawer-foot", "Reviewing costs ");
  foot.append(el("b", "", "no tokens"), document.createTextNode(": catch bugs before they ship."));
  return foot;
}

function buildSheetNodes(): SheetNodes {
  sheetSeq += 1;
  const titleId = `review-queue-title-${String(sheetSeq)}`;
  const nodes: SheetNodes = {
    dialog: el("dialog", "drawer sheet review-queue"),
    badge: el("span", "badge"),
    badgeSr: srOnly(),
    close: button("icon-btn"),
    limitRow: el("p", "limit-row"),
    limitCountdown: el("span", "num"),
    list: el("ul", "queue"),
  };
  nodes.dialog.setAttribute("aria-labelledby", titleId);
  nodes.close.autofocus = true;
  const grip = el("span", "drawer-grip");
  grip.setAttribute("aria-hidden", "true");
  const limitText = document.createTextNode("You've hit your usage limit");
  nodes.limitRow.append(icon("bolt"), limitText, nodes.limitCountdown);
  nodes.dialog.append(
    grip,
    buildHead(titleId, nodes.badge, nodes.badgeSr, nodes.close),
    nodes.limitRow,
    nodes.list,
    buildFoot(),
  );
  return nodes;
}

function rowHandlers(sheet: Sheet): QueueRowHandlers {
  return {
    onToggle: (itemId) => {
      sheet.expandedId = sheet.expandedId === itemId ? null : itemId;
      if (sheet.lastState) syncRows(sheet, sheet.lastState);
    },
    onLine: (itemId, lineIndex) => {
      sheet.ctx.dispatch({ type: "ReviewQueuedHunk", itemId, lineIndex });
    },
    onClean: (itemId) => {
      sheet.ctx.dispatch({ type: "ReviewQueuedHunk", itemId, lineIndex: null });
    },
  };
}

/** Drops rows whose item left the queue; returns true if one of them held keyboard focus. */
function removeStaleRows(sheet: Sheet, keep: ReadonlySet<string>): boolean {
  const active = document.activeElement;
  let lostFocus = false;
  for (const [id, row] of sheet.rows) {
    if (keep.has(id)) continue;
    lostFocus ||= active !== null && row.element.contains(active);
    row.element.remove();
    sheet.rows.delete(id);
  }
  return lostFocus;
}

function reconcile(sheet: Sheet, items: readonly QueuedReviewItem[]): void {
  const keep = new Set(items.map((item) => item.id));
  const lostFocus = removeStaleRows(sheet, keep);
  if (sheet.expandedId !== null && !keep.has(sheet.expandedId)) sheet.expandedId = null;
  for (const item of items) {
    const row = sheet.rows.get(item.id) ?? createQueueRow(item, rowHandlers(sheet));
    sheet.rows.set(item.id, row);
    sheet.nodes.list.append(row.element);
  }
  if (lostFocus) (sheet.rows.values().next().value?.toggle ?? sheet.nodes.close).focus();
}

function syncRows(sheet: Sheet, state: GameState): void {
  const items = state.reviewQueue;
  const nextSignature = items.map((item) => item.id).join("|");
  if (nextSignature !== sheet.signature) {
    reconcile(sheet, items);
    sheet.signature = nextSignature;
  }
  for (const item of items) {
    const isExpanded = item.id === sheet.expandedId;
    sheet.rows.get(item.id)?.update(item, state.pipeline.pullRequests, isExpanded);
  }
}

function updateSheet(sheet: Sheet, state: GameState): void {
  const { nodes } = sheet;
  sheet.lastState = state;
  syncRows(sheet, state);
  const count = state.reviewQueue.length;
  writeText(nodes.badge, formatBadgeCount(count));
  const noun = count === 1 ? "commit" : "commits";
  writeText(nodes.badgeSr, `, ${String(count)} ${noun} queued`);
  writeHidden(nodes.limitRow, !isRateLimited(state));
  writeText(nodes.limitCountdown, limitCountdownText(state));
  if (state.reviewQueue.length === 0 && nodes.dialog.open) nodes.dialog.close();
}

/** Wires close button, Esc (native `close`), backdrop taps and focus return; returns the unbinder. */
function bindSheetEvents(sheet: Sheet): () => void {
  const { dialog, close } = sheet.nodes;
  const onClose = (): void => {
    sheet.expandedId = null;
    if (sheet.lastState) syncRows(sheet, sheet.lastState);
    if (sheet.opener?.isConnected) sheet.opener.focus();
    sheet.opener = null;
  };
  const onCloseClick = (): void => {
    dialog.close();
  };
  const onBackdropClick = (event: MouseEvent): void => {
    if (event.target === dialog) dialog.close();
  };
  dialog.addEventListener("close", onClose);
  dialog.addEventListener("click", onBackdropClick);
  close.addEventListener("click", onCloseClick);
  return () => {
    dialog.removeEventListener("close", onClose);
    dialog.removeEventListener("click", onBackdropClick);
    close.removeEventListener("click", onCloseClick);
  };
}

/** Creates the (closed) sheet. Append `element` anywhere connected; showModal lifts it to the top layer. */
export function createReviewQueueSheet(ctx: RenderContext): ReviewQueueSheet {
  const sheet: Sheet = {
    ctx,
    nodes: buildSheetNodes(),
    rows: new Map(),
    signature: "",
    expandedId: null,
    opener: null,
    lastState: null,
  };
  const unbind = bindSheetEvents(sheet);
  const { dialog } = sheet.nodes;
  return {
    element: dialog,
    open(opener) {
      if (dialog.open || !dialog.isConnected) return;
      sheet.opener = opener;
      dialog.showModal();
      sheet.nodes.close.focus();
    },
    update(state) {
      updateSheet(sheet, state);
    },
    destroy() {
      unbind();
      if (dialog.open) dialog.close();
      dialog.remove();
      sheet.rows.clear();
    },
  };
}
