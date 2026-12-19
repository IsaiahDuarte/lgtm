/**
 * One Review Queue row, keyed by queued-item id: a summary line with a Review toggle and, once
 * expanded, the commit's lines as 44px buttons plus a "Looks clean" action. Lines are built lazily
 * on first expand (queued items are immutable, so they never need rebuilding).
 */
import type { PullRequest, QueuedReviewItem } from "../core/domain-types";
import { button, el, icon, writeAttr, writeHidden, writeText } from "./dom";
import { buildReviewLines } from "./pipeline-code-lines";
import { STAGE_COLUMNS } from "./pipeline-model";
import { describeQueueItem } from "./pipeline-status-model";

export interface QueueRowHandlers {
  readonly onToggle: (itemId: string) => void;
  readonly onLine: (itemId: string, lineIndex: number) => void;
  readonly onClean: (itemId: string) => void;
}

export interface QueueRow {
  readonly element: HTMLLIElement;
  readonly toggle: HTMLButtonElement;
  update(item: QueuedReviewItem, prs: readonly PullRequest[], isExpanded: boolean): void;
}

let queueRowSeq = 0;

function buildBody(item: QueuedReviewItem, handlers: QueueRowHandlers): HTMLElement[] {
  const hint = el("p", "q-hint", "Tap the line with the bug, or mark it clean.");
  const scroll = el("div", "code-scroll");
  scroll.append(
    buildReviewLines(item.lines, (lineIndex) => {
      handlers.onLine(item.id, lineIndex);
    }),
  );
  const actions = el("div", "q-actions");
  const clean = button("btn btn-sm hit");
  clean.append(icon("check", "icon-sm"), document.createTextNode("Looks clean"));
  clean.addEventListener("click", () => {
    handlers.onClean(item.id);
  });
  actions.append(clean);
  return [hint, scroll, actions];
}

function buildToggle(bodyId: string, label: HTMLSpanElement) {
  const toggle = button("btn btn-sm hit q-toggle");
  toggle.setAttribute("aria-controls", bodyId);
  const toggleIcon = icon("eye", "icon-sm");
  toggle.append(toggleIcon, label);
  return { toggle, toggleUse: toggleIcon.querySelector("use") };
}

interface RowNodes {
  readonly element: HTMLLIElement;
  readonly title: HTMLSpanElement;
  readonly metaUse: Element | null;
  readonly metaText: HTMLSpanElement;
  readonly toggle: HTMLButtonElement;
  readonly toggleUse: Element | null;
  readonly toggleLabel: HTMLSpanElement;
  readonly body: HTMLDivElement;
}

function buildRowNodes(bodyId: string): RowNodes {
  const metaIcon = icon("commit");
  const toggleLabel = el("span", "q-toggle-lbl", "Review");
  const { toggle, toggleUse } = buildToggle(bodyId, toggleLabel);
  const nodes: RowNodes = {
    element: el("li", "q-item"),
    title: el("span", "q-title"),
    metaUse: metaIcon.querySelector("use"),
    metaText: el("span", "q-meta-text"),
    toggle,
    toggleUse,
    toggleLabel,
    body: el("div", "q-body"),
  };
  const meta = el("span", "q-meta");
  meta.append(metaIcon, nodes.metaText);
  const txt = el("span", "q-txt");
  txt.append(nodes.title, meta);
  const row = el("div", "q-row");
  row.append(txt, nodes.toggle);
  nodes.body.id = bodyId;
  nodes.body.setAttribute("data-state", "reviewing");
  nodes.body.hidden = true;
  nodes.element.append(row, nodes.body);
  return nodes;
}

/** Creates a row for one queued item. */
export function createQueueRow(item: QueuedReviewItem, handlers: QueueRowHandlers): QueueRow {
  queueRowSeq += 1;
  const nodes = buildRowNodes(`q-body-${String(queueRowSeq)}`);
  nodes.toggle.addEventListener("click", () => {
    handlers.onToggle(item.id);
  });

  function update(next: QueuedReviewItem, prs: readonly PullRequest[], isExpanded: boolean): void {
    const model = describeQueueItem(next, prs);
    const verb = isExpanded ? "Collapse" : "Review";
    writeAttr(nodes.element, "data-stage", model.stage);
    writeText(nodes.title, model.title);
    writeText(nodes.metaText, model.meta);
    const stageIcon = STAGE_COLUMNS.find((column) => column.id === model.stage)?.iconId;
    if (nodes.metaUse) writeAttr(nodes.metaUse, "href", `#i-${stageIcon ?? "commit"}`);
    if (nodes.toggleUse) writeAttr(nodes.toggleUse, "href", isExpanded ? "#i-chev-down" : "#i-eye");
    writeAttr(nodes.toggle, "aria-label", `${verb} ${model.ariaLabel}`);
    writeAttr(nodes.toggle, "aria-expanded", isExpanded ? "true" : "false");
    writeText(nodes.toggleLabel, verb);
    if (isExpanded && nodes.body.childElementCount === 0) {
      nodes.body.append(...buildBody(next, handlers));
    }
    writeHidden(nodes.body, !isExpanded);
  }

  update(item, [], false);
  return { element: nodes.element, toggle: nodes.toggle, update };
}
