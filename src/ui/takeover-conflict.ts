/**
 * Merge conflict takeover pane: the file, the ticket-spec hint (so the pick is a fair skill read,
 * not a coin flip), then the real diff: 2-3 context lines, the two competing blocks (`Ours` vs
 * `Theirs`, labelled by lane) and the trailing context, in syntax-highlighted mono. The dock holds
 * `Keep Ours` / `Keep Theirs`. Never reads `correctSide`.
 */
import type { MergeConflictState } from "../core/domain-types";
import type { GameState } from "../core/state";
import { el, icon, writeHidden, writeText } from "./dom";
import type { CodeLineRenderer, TakeoverPane } from "./takeover-types";

/** Shown when an older save's conflict has no ticket hint. */
const FALLBACK_HINT = "Keep the version that matches what the ticket asked for.";

function codeLine(renderCode: CodeLineRenderer, text: string, className: string): HTMLLIElement {
  const item = el("li", `mc-line ${className}`);
  item.append(renderCode(text));
  return item;
}

function sideBlock(
  renderCode: CodeLineRenderer,
  side: "ours" | "theirs",
  lane: number,
  snippet: string,
): HTMLElement {
  const block = el("div", `mc-side mc-${side}`);
  const head = el("p", "mc-side-head");
  const name = side === "ours" ? "Ours" : "Theirs";
  head.append(el("strong", "", name), el("span", "", ` · Lane ${String(lane + 1)}`));
  const lines = el("ol", "mc-code");
  lines.append(...snippet.split("\n").map((text) => codeLine(renderCode, text, "mc-change")));
  block.append(head, lines);
  return block;
}

function contextBlock(renderCode: CodeLineRenderer, lines: readonly string[]): HTMLOListElement {
  const list = el("ol", "mc-code mc-context");
  list.setAttribute("aria-label", "Unchanged context");
  list.append(...lines.slice(-3).map((text) => codeLine(renderCode, text, "mc-ctx")));
  list.hidden = lines.length === 0;
  return list;
}

function buildDiff(renderCode: CodeLineRenderer, conflict: MergeConflictState): HTMLElement[] {
  return [
    contextBlock(renderCode, conflict.contextBefore ?? []),
    sideBlock(renderCode, "ours", conflict.laneA, conflict.oursSnippet),
    sideBlock(renderCode, "theirs", conflict.laneB, conflict.theirsSnippet),
    contextBlock(renderCode, (conflict.contextAfter ?? []).slice(0, 3)),
  ];
}

/** Creates the conflict pane; the diff is rebuilt once per conflict id. */
export function createConflictPane(renderCode: CodeLineRenderer): TakeoverPane {
  const element = el("section", "tk-pane tk-conflict");
  const file = el("p", "mc-file");
  const fileName = el("span", "mono");
  file.append(icon("file", "icon-sm"), fileName);
  const hint = el("aside", "mc-hint");
  const hintText = el("p", "mc-hint-text");
  hint.append(el("p", "mc-hint-lbl", "Ticket spec"), hintText);
  const diff = el("div", "mc-diff");
  element.append(file, hint, diff);
  let shownId = "";
  return {
    element,
    update(state: GameState) {
      const conflict = state.mergeConflict;
      if (conflict === null) return;
      writeText(fileName, conflict.filePath);
      writeText(hintText, conflict.hint ?? FALLBACK_HINT);
      writeHidden(hint, false);
      if (conflict.id === shownId) return;
      shownId = conflict.id;
      diff.replaceChildren(...buildDiff(renderCode, conflict));
    },
  };
}
