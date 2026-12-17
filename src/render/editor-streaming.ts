/**
 * Streaming hunk row: 1-line Claude-style prompt echo at top, model-flavored spinner verb +
 * mid-stream tool micro-beat inside `.hunk-head .status`, and lines appearing as `streamProgress`
 * grows with the caret on the last visible line.
 */
import type { EditorHunk } from "../core/domain-types";
import { el, writeClass, writeText } from "./dom";
import { buildCodeLine } from "./editor-code";
import type { RowView } from "./editor-list";
import type { EditorRow } from "./editor-model";
import { buildDiffStat, buildFileLabel } from "./editor-rows";
import { countDiffStat, formatDiffStat, resolveHunkFilePath, visibleLineCount } from "./hunk-meta";
import type { HunkFlavor } from "./prompt-flavor";

type StreamingRow = Extract<EditorRow, { kind: "streaming" }>;

const TOOL_BEAT_THRESHOLD = 0.45;

interface StreamingParts {
  readonly code: HTMLOListElement;
  readonly added: HTMLSpanElement;
  readonly removed: HTMLSpanElement;
  readonly statusText: HTMLSpanElement;
  readonly lines: HTMLLIElement[];
}

function buildStatus(initialVerb: string): {
  readonly element: HTMLSpanElement;
  readonly text: HTMLSpanElement;
} {
  const status = el("span", "status");
  const dots = el("span", "dots");
  dots.setAttribute("aria-hidden", "true");
  dots.append(el("i"), el("i"), el("i"));
  const text = el("span", "status-text", initialVerb);
  status.append(dots, text);
  return { element: status, text };
}

function statusBeatForProgress(hunk: EditorHunk, flavor: HunkFlavor): string {
  if (flavor.streamToolBeat !== null && hunk.streamProgress >= TOOL_BEAT_THRESHOLD) {
    return flavor.streamToolBeat;
  }
  return flavor.streamVerb;
}

function syncStreamedLines(parts: StreamingParts, hunk: EditorHunk, flavor: HunkFlavor): void {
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
  writeText(parts.statusText, statusBeatForProgress(hunk, flavor));
}

/** Builds a streaming row whose `update` appends newly streamed lines & tool beats with guarded writes. */
export function buildStreamingRow(row: StreamingRow): RowView {
  const path = resolveHunkFilePath(row.hunk);
  const item = el("li", "hunk");
  item.dataset["state"] = "streaming";
  const article = el("article");
  article.setAttribute("aria-label", `Hunk streaming: ${path}`);
  const promptEcho = el("p", "hunk-prompt", row.flavor.userPrompt);
  const head = el("div", "hunk-head");
  const stat = buildDiffStat({ added: 0, removed: 0 });
  const status = buildStatus(row.flavor.streamVerb);
  head.append(buildFileLabel(path), stat.element, el("span", "spacer"), status.element);
  const scroll = el("div", "code-scroll");
  const code = el("ol", "code");
  scroll.append(code);
  article.append(promptEcho, head, scroll);
  item.append(article);
  const parts: StreamingParts = {
    code,
    added: stat.added,
    removed: stat.removed,
    statusText: status.text,
    lines: [],
  };
  return {
    element: item,
    signature: row.signature,
    update(next) {
      if (next.kind === "streaming") syncStreamedLines(parts, next.hunk, next.flavor);
    },
  };
}
