/**
 * Merge conflict takeover pane: the file, the ticket-spec hint (so the pick is a fair skill read,
 * not a coin flip), then the real diff: 2-3 context lines, the two competing blocks (`Ours` vs
 * `Theirs`, labelled by lane) and the trailing context, in syntax-highlighted mono. The dock holds
 * `Keep Ours` / `Keep Theirs`. Never reads `correctSide`. With Quill Swarm the Merge Lord chain
 * shows as pips (`Merge Lord ●●○ 2/3`), or as the live `MERGE LORD ×2 · 0:24` badge.
 */
import type { MergeConflictSide, MergeConflictState } from "../core/domain-types";
import { selectQuirkCuesView } from "../core/selectors/v6-selectors";
import type { QuirkCuesView } from "../core/selectors/v6-selectors";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeHidden, writeText } from "./dom";
import { formatCountdown } from "./format";
import type { CodeLineRenderer, TakeoverPane } from "./takeover-types";

/** Shown when an older save's conflict has no ticket hint. */
const FALLBACK_HINT = "Keep the version that matches what the ticket asked for.";

/** `Merge Lord 2/3` while chaining, `MERGE LORD ×2 · 0:24` while live, or null when idle. */
export function mergeLordText(cues: QuirkCuesView): string | null {
  if (cues.mergeLordActive) return `Merge Lord ×2 · ${formatCountdown(cues.mergeLordRemainingSec)}`;
  if (cues.mergeLordChain <= 0) return null;
  return `Merge Lord ${String(cues.mergeLordChain)}/${String(cues.mergeLordTarget)}`;
}

function buildLordRow(): { readonly row: HTMLElement; readonly text: HTMLSpanElement } {
  const row = el("p", "mc-lord");
  row.hidden = true;
  const text = el("span", "mc-lord-txt num");
  const pips = el("span", "mc-lord-pips");
  pips.setAttribute("aria-hidden", "true");
  row.append(icon("merge-lord", "icon-sm"), pips, text);
  return { row, text };
}

function renderLord(row: HTMLElement, text: HTMLSpanElement, cues: QuirkCuesView): void {
  const label = mergeLordText(cues);
  writeHidden(row, label === null);
  if (label === null) return;
  writeText(text, label);
  writeAttr(row, "data-active", cues.mergeLordActive ? "true" : null);
  writeAttr(row, "data-chain", String(Math.min(cues.mergeLordChain, cues.mergeLordTarget)));
}

function codeLine(renderCode: CodeLineRenderer, text: string, className: string): HTMLLIElement {
  const item = el("li", `mc-line ${className}`);
  item.append(renderCode(text));
  return item;
}

function sideBlock(
  renderCode: CodeLineRenderer,
  side: MergeConflictSide,
  lane: number,
  snippet: string,
  onResolve: (choice: MergeConflictSide) => void,
): HTMLButtonElement {
  const block = button(`mc-side mc-${side}`);
  block.dataset["action"] = side;
  block.setAttribute("aria-keyshortcuts", side === "ours" ? "1" : "2");
  const head = el("span", "mc-side-head");
  const name = side === "ours" ? "Ours" : "Theirs";
  const title = el("span", "mc-side-title");
  title.append(el("strong", "", name), el("span", "", ` · Lane ${String(lane + 1)}`));
  const cue = el("span", "mc-side-cue", side === "ours" ? "Keep Ours" : "Keep Theirs");
  head.append(title, cue);
  const lines = el("span", "mc-code");
  lines.append(
    ...snippet.split("\n").map((text) => {
      const line = el("span", "mc-line mc-change");
      line.append(renderCode(text));
      return line;
    }),
  );
  block.append(head, lines);
  block.addEventListener("click", () => {
    onResolve(side);
  });
  return block;
}

function contextBlock(renderCode: CodeLineRenderer, lines: readonly string[]): HTMLOListElement {
  const list = el("ol", "mc-code mc-context");
  list.setAttribute("aria-label", "Unchanged context");
  list.append(...lines.slice(-3).map((text) => codeLine(renderCode, text, "mc-ctx")));
  list.hidden = lines.length === 0;
  return list;
}

function buildDiff(
  renderCode: CodeLineRenderer,
  conflict: MergeConflictState,
  onResolve: (choice: MergeConflictSide) => void,
): HTMLElement[] {
  return [
    contextBlock(renderCode, conflict.contextBefore ?? []),
    sideBlock(renderCode, "ours", conflict.laneA, conflict.oursSnippet, onResolve),
    sideBlock(renderCode, "theirs", conflict.laneB, conflict.theirsSnippet, onResolve),
    contextBlock(renderCode, (conflict.contextAfter ?? []).slice(0, 3)),
  ];
}

/** Creates the conflict pane; the diff is rebuilt once per conflict id. */
export function createConflictPane(
  renderCode: CodeLineRenderer,
  onResolve: (choice: MergeConflictSide) => void,
): TakeoverPane {
  const element = el("section", "tk-pane tk-conflict");
  const file = el("p", "mc-file");
  const fileName = el("span", "mono");
  file.append(icon("file", "icon-sm"), fileName);
  const hint = el("aside", "mc-hint");
  const hintText = el("p", "mc-hint-text");
  hint.append(el("p", "mc-hint-lbl", "Ticket spec"), hintText);
  const diff = el("div", "mc-diff");
  const lord = buildLordRow();
  element.append(lord.row, file, hint, diff);
  let shownId = "";
  return {
    element,
    update(state: GameState) {
      const conflict = state.mergeConflict;
      if (conflict === null) return;
      renderLord(lord.row, lord.text, selectQuirkCuesView(state));
      writeText(fileName, conflict.filePath);
      writeText(hintText, conflict.hint ?? FALLBACK_HINT);
      writeHidden(hint, false);
      if (conflict.id === shownId) return;
      shownId = conflict.id;
      diff.replaceChildren(...buildDiff(renderCode, conflict, onResolve));
    },
  };
}
