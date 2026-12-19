/**
 * The hunk under judgement as a readable terminal diff card:
 *  - On pending hunks: a clean 2-line Claude-Code transcript (your prompt `> ...` + Quill's full
 *    reply `✦ ...` on its own line so nothing ever truncates next to the filename); collapses
 *    automatically when reviewing so the diff owns the screen;
 *  - Compact diff header (`SubmitButton.tsx +4 −0`, Bug Sense / Reviewing N/M / Auto-scanned chips);
 *  - Crisp syntax-highlighted code rows (`data-checked` ✓ and `data-scanning-line` cursor).
 * Rows are never buttons; review steps are guarded attribute writes, never a rebuild.
 */
import type { EditorHunk } from "../core/domain-types";
import { el, icon, writeAttr, writeText } from "./dom";
import { reviewProgress } from "./dock-review";
import type { ReviewLineState } from "./editor-code";
import { buildReviewLine, writeReviewLineState } from "./editor-code";
import type { RowView } from "./editor-list";
import type { EditorRow } from "./editor-model";
import { buildDiffStat, buildFileLabel } from "./editor-rows";
import type { DiffStat } from "./hunk-meta";
import { hunkDiffStat, plural, resolveHunkFilePath } from "./hunk-meta";
import {
  appendHunkRiskAndLintHead,
  applyHunkRiskAttr,
  buildFoldRow,
  firstScanIndex,
  lintFixedLineIndex,
  partitionHunkCode,
} from "./v9-diff-risk";

type ActiveRow = Extract<EditorRow, { kind: "active" }>;

const LEADING_CARET = /^>\s*/;
const LEADING_SPARKLE = /^[\s✦✧*]+/u;
const FIRST_SENTENCE = /^.*?[!.?:](?=\s|$)/u;

/** Quill's reply trimmed cleanly without the leading sparkle (`You're absolutely right!`). */
export function quillQuote(aiReply: string): string {
  const text = aiReply.replace(LEADING_SPARKLE, "").trim();
  return FIRST_SENTENCE.exec(text)?.[0] ?? text;
}

/** Review state of line `index`: checked above the cursor, the cursor itself, or not yet read. */
export function lineReviewState(
  row: ActiveRow,
  index: number,
  foldedIndices: ReadonlySet<number> = new Set(),
): ReviewLineState {
  if (row.autoScanned) return "checked";
  const { checked, total } = reviewProgress(row.hunk);
  if (index < checked) return "checked";
  const scanIndex = firstScanIndex(total, checked, foldedIndices);
  return row.hunk.status === "reviewing" && index === scanIndex ? "scanning" : "unchecked";
}

function articleLabel(row: ActiveRow, path: string, stat: DiffStat): string {
  if (row.hunk.status === "reviewing") {
    const { checked, total } = reviewProgress(row.hunk, row.collapsedBoilerplateReview);
    const progress = `${String(checked)} of ${plural(total, "line")} checked`;
    return `Reviewing ${path}: ${progress}. Press Review for the next line, or LGTM to ship.`;
  }
  const removed = stat.removed > 0 ? `, ${String(stat.removed)} removed` : "";
  const lead = `Hunk: ${path}, ${plural(stat.added, "line")} added${removed}.`;
  if (row.autoScanned) return `${lead} Auto-scanned. Press LGTM below.`;
  return `${lead} Press LGTM for instant cash, or Review to check it line by line.`;
}

function chip(className: string, iconId: string, label: string): HTMLSpanElement {
  const node = el("span", `chip ${className}`);
  node.append(icon(iconId), document.createTextNode(label));
  return node;
}

function buildPendingTranscript(row: ActiveRow): HTMLDivElement | null {
  if (row.hunk.status !== "pending") return null;
  const wrap = el("div", "hunk-transcript");
  const prompt = el("p", "hunk-prompt-line");
  const caret = el("span", "prompt-caret", ">");
  caret.setAttribute("aria-hidden", "true");
  prompt.append(
    caret,
    el("span", "hunk-prompt-text", row.flavor.userPrompt.replace(LEADING_CARET, "")),
  );
  wrap.append(prompt);
  if (row.showFlavor) {
    const quote = el("p", "hunk-quote");
    quote.append(
      icon("quill", "icon-sm"),
      el("q", "", row.flavor.aiReply.replace(LEADING_SPARKLE, "").trim()),
    );
    wrap.append(quote);
  }
  return wrap;
}

interface HeadParts {
  readonly head: HTMLDivElement;
  /** `2/5` inside the Reviewing chip (null when the hunk is not under review). */
  readonly reviewCount: HTMLSpanElement | null;
}

function buildHead(row: ActiveRow, path: string, stat: DiffStat): HeadParts {
  const head = el("div", "hunk-head");
  head.append(buildFileLabel(path), buildDiffStat(stat).element, el("span", "spacer"));
  appendHunkRiskAndLintHead(head, row.hunk);
  if (row.hasBugSense && row.hunk.bug !== null) {
    const sense = chip("chip-sense", "flame", "Bug Sense");
    sense.append(el("span", "num", "1"));
    head.append(sense);
  }
  let reviewCount: HTMLSpanElement | null = null;
  if (row.hunk.status === "reviewing") {
    const reviewing = chip("chip-info chip-reviewing", "eye", "Reviewing");
    reviewCount = el("span", "num");
    reviewing.append(reviewCount);
    head.append(reviewing);
  }
  if (row.autoScanned) head.append(chip("chip-ok chip-autoscan", "check", "Auto-scanned"));
  return { head, reviewCount };
}

interface CodeParts {
  readonly scroll: HTMLDivElement;
  readonly lines: readonly HTMLLIElement[];
  readonly foldedIndices: ReadonlySet<number>;
}

function buildCode(row: ActiveRow): CodeParts {
  const scroll = el("div", "code-scroll");
  const code = el("ol", "code");
  const sensedIndex = row.hasBugSense ? (row.hunk.bug?.lineIndex ?? -1) : -1;
  const lintIndex = lintFixedLineIndex(row.hunk);
  const { segments, foldedIndices } = partitionHunkCode(
    row.hunk.id,
    row.hunk.lines,
    row.hunk.riskTag,
    sensedIndex,
    row.collapsedBoilerplateReview,
  );
  const lines: HTMLLIElement[] = new Array<HTMLLIElement>(row.hunk.lines.length);
  for (const seg of segments) {
    if (seg.kind === "line") {
      const node = buildReviewLine(seg.line, seg.index === sensedIndex, seg.index === lintIndex);
      lines[seg.index] = node;
      code.append(node);
    } else {
      const foldNodes = seg.indices.map((idx, pos) => {
        const line = seg.lines[pos];
        if (line === undefined) return el("li", "ln");
        const node = buildReviewLine(line, idx === sensedIndex, idx === lintIndex);
        lines[idx] = node;
        return node;
      });
      code.append(buildFoldRow(seg.id, foldNodes));
    }
  }
  scroll.append(code);
  return { scroll, lines, foldedIndices };
}

/** Builds the active hunk row; `update` walks the review cursor with guarded writes. */
export function buildActiveHunkRow(row: ActiveRow): RowView {
  const { hunk }: { hunk: EditorHunk } = row;
  const item = el("li", "hunk is-active");
  item.dataset["state"] = hunk.status;
  applyHunkRiskAttr(item, hunk);
  const path = resolveHunkFilePath(hunk);
  const stat = hunkDiffStat(hunk);
  const article = el("article");
  const transcript = buildPendingTranscript(row);
  const { head, reviewCount } = buildHead(row, path, stat);
  const { scroll, lines, foldedIndices } = buildCode(row);
  if (transcript) article.append(transcript);
  article.append(head, scroll);
  item.append(article);
  const update = (next: EditorRow): void => {
    if (next.kind !== "active") return;
    writeAttr(article, "aria-label", articleLabel(next, path, stat));
    const { checked, total } = reviewProgress(next.hunk, next.collapsedBoilerplateReview);
    if (reviewCount) writeText(reviewCount, `${String(checked)}/${String(total)}`);
    lines.forEach((node, index) => {
      writeReviewLineState(node, lineReviewState(next, index, foldedIndices));
    });
  };
  update(row);
  return { element: item, signature: row.signature, update };
}
