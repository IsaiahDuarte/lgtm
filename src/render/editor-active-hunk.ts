/**
 * The hunk under judgement as a pure, readable diff card: file header (`+N −M`) and crisp
 * syntax-highlighted lines. Every line is a 44px button: spot the bug and tap it for an instant
 * Eagle Eye (the dock below says LGTM / Review). While the dock's Review scan runs, the editor marks
 * the card `data-scanning="true"` and the hidden `Scanning…` chip shows. No gestures.
 */
import type { EditorHunk } from "../core/domain-types";
import { el, icon } from "./dom";
import { buildReviewLine } from "./editor-code";
import type { RowView } from "./editor-list";
import type { EditorRow } from "./editor-model";
import { buildDiffStat, buildFileLabel } from "./editor-rows";
import type { DiffStat } from "./hunk-meta";
import { hunkDiffStat, plural, resolveHunkFilePath } from "./hunk-meta";

type ActiveRow = Extract<EditorRow, { kind: "active" }>;

/** Player intents the active hunk can raise (the view maps them to Commands). */
export interface ActiveHunkActions {
  readonly tapLine: (hunkId: string, lineIndex: number) => void;
}

function articleLabel(hunk: EditorHunk, path: string, stat: DiffStat): string {
  if (hunk.status === "reviewing") {
    return `Reviewing ${path}. Tap the line with the bug, or press Looks Clean below.`;
  }
  const removed = stat.removed > 0 ? `, ${String(stat.removed)} removed` : "";
  const lead = `Hunk: ${path}, ${plural(stat.added, "line")} added${removed}.`;
  return `${lead} Tap a line you think is buggy, or press LGTM or Review below.`;
}

function chip(className: string, iconId: string, label: string): HTMLSpanElement {
  const node = el("span", `chip ${className}`);
  node.append(icon(iconId), document.createTextNode(label));
  return node;
}

function buildHead(row: ActiveRow, path: string, stat: DiffStat): HTMLDivElement {
  const head = el("div", "hunk-head");
  head.append(buildFileLabel(path), buildDiffStat(stat).element, el("span", "spacer"));
  if (row.hasBugSense && row.hunk.bug !== null) {
    const sense = chip("chip-sense", "flame", "Bug Sense");
    sense.append(el("span", "num", "1"));
    head.append(sense);
  }
  if (row.hunk.status === "reviewing") head.append(chip("chip-info", "eye", "Reviewing"));
  head.append(chip("chip-info chip-scan", "eye", "Scanning…"));
  return head;
}

function buildCode(row: ActiveRow, actions: ActiveHunkActions): HTMLDivElement {
  const { hunk } = row;
  const scroll = el("div", "code-scroll");
  const code = el("ol", "code");
  const sensedIndex = row.hasBugSense ? (hunk.bug?.lineIndex ?? -1) : -1;
  hunk.lines.forEach((line, index) => {
    code.append(
      buildReviewLine(line, index, index === sensedIndex, () => {
        actions.tapLine(hunk.id, index);
      }),
    );
  });
  scroll.append(code);
  return scroll;
}

/** Builds the active hunk row (a readable diff card; review lines dispatch through `actions`). */
export function buildActiveHunkRow(row: ActiveRow, actions: ActiveHunkActions): RowView {
  const { hunk } = row;
  const item = el("li", "hunk is-active");
  item.dataset["state"] = hunk.status;
  const path = resolveHunkFilePath(hunk);
  const stat = hunkDiffStat(hunk);
  const article = el("article");
  article.setAttribute("aria-label", articleLabel(hunk, path, stat));
  article.append(buildHead(row, path, stat), buildCode(row, actions));
  item.append(article);
  return { element: item, signature: row.signature };
}
