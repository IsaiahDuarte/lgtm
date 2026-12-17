/** Streaming hunk row: lines appear as `streamProgress` grows; the last visible line carries the caret. */
import type { EditorHunk } from "../core/domain-types";
import { el, writeClass, writeText } from "./dom";
import { buildCodeLine } from "./editor-code";
import type { EditorRow } from "./editor-model";
import type { RowView } from "./editor-list";
import { buildDiffStat, buildFileLabel } from "./editor-rows";
import { countDiffStat, formatDiffStat, resolveHunkFilePath, visibleLineCount } from "./hunk-meta";

type StreamingRow = Extract<EditorRow, { kind: "streaming" }>;

interface StreamingParts {
  readonly code: HTMLOListElement;
  readonly added: HTMLSpanElement;
  readonly removed: HTMLSpanElement;
  readonly lines: HTMLLIElement[];
}

function buildStatus(): HTMLSpanElement {
  const status = el("span", "status");
  const dots = el("span", "dots");
  dots.setAttribute("aria-hidden", "true");
  dots.append(el("i"), el("i"), el("i"));
  status.append(dots, document.createTextNode(" streaming"));
  return status;
}

function syncStreamedLines(parts: StreamingParts, hunk: EditorHunk): void {
  const { lines, code } = parts;
  const count = visibleLineCount(hunk);
  while (lines.length < count) {
    const line = hunk.lines[lines.length];
    if (line === undefined) break;
    const node = buildCodeLine(line);
    lines.push(node);
    code.append(node);
  }
  while (lines.length > count) lines.pop()?.remove();
  lines.forEach((node, index) => {
    writeClass(node, "typing", index === lines.length - 1);
  });
  const texts = formatDiffStat(countDiffStat(hunk.lines.slice(0, lines.length)));
  writeText(parts.added, texts.added);
  writeText(parts.removed, texts.removed);
}

/** Builds a streaming row whose `update` appends newly streamed lines with guarded writes only. */
export function buildStreamingRow(row: StreamingRow): RowView {
  const path = resolveHunkFilePath(row.hunk);
  const item = el("li", "hunk");
  item.dataset["state"] = "streaming";
  const article = el("article");
  article.setAttribute("aria-label", `Hunk streaming: ${path}`);
  const head = el("div", "hunk-head");
  const stat = buildDiffStat({ added: 0, removed: 0 });
  head.append(buildFileLabel(path), stat.element, el("span", "spacer"), buildStatus());
  const scroll = el("div", "code-scroll");
  const code = el("ol", "code");
  scroll.append(code);
  article.append(head, scroll);
  item.append(article);
  const parts: StreamingParts = { code, added: stat.added, removed: stat.removed, lines: [] };
  return {
    element: item,
    signature: row.signature,
    update(next) {
      if (next.kind === "streaming") syncStreamedLines(parts, next.hunk);
    },
  };
}
