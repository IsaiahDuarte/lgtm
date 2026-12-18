/**
 * The hunk under judgement as a pure, readable diff card: ONE compact header row
 * (`ClaimForm.tsx +6 −0 · ✎ "You're absolutely right!"`, the Quill one-liner once per PR), state
 * chips (Bug Sense, `Reviewing 2/5`, Auto-scanned ✓), and crisp syntax-highlighted code rows. Rows
 * are never buttons: each Review tap in the dock checks the next line, so checked rows get a green
 * gutter ✓ (`data-checked`) and the review cursor (`data-scanning-line`) steps down the diff. The
 * row is built once per status; review steps are guarded attribute writes, never a rebuild.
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

type ActiveRow = Extract<EditorRow, { kind: "active" }>;

const LEADING_SPARKLE = /^[\s✦✧*]+/u;
const FIRST_SENTENCE = /^.*?[!.?](?=\s|$)/u;

/** Quill's reply trimmed to its first sentence, without the leading sparkle (`You're absolutely right!`). */
export function quillQuote(aiReply: string): string {
  const text = aiReply.replace(LEADING_SPARKLE, "").trim();
  return FIRST_SENTENCE.exec(text)?.[0] ?? text;
}

/** Review state of line `index`: checked above the cursor, the cursor itself, or not yet read. */
export function lineReviewState(row: ActiveRow, index: number): ReviewLineState {
  if (row.autoScanned) return "checked";
  const { checked } = reviewProgress(row.hunk);
  if (index < checked) return "checked";
  return row.hunk.status === "reviewing" && index === checked ? "scanning" : "unchecked";
}

function articleLabel(row: ActiveRow, path: string, stat: DiffStat): string {
  if (row.hunk.status === "reviewing") {
    const { checked, total } = reviewProgress(row.hunk);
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

interface HeadParts {
  readonly head: HTMLDivElement;
  /** `2/5` inside the Reviewing chip (null when the hunk is not under review). */
  readonly reviewCount: HTMLSpanElement | null;
}

function buildHead(row: ActiveRow, path: string, stat: DiffStat): HeadParts {
  const head = el("div", "hunk-head");
  head.append(buildFileLabel(path), buildDiffStat(stat).element);
  if (row.showFlavor && row.hunk.status === "pending") {
    const quote = el("span", "hunk-quote");
    quote.append(icon("quill", "icon-sm"), el("q", "", quillQuote(row.flavor.aiReply)));
    head.append(quote);
  }
  head.append(el("span", "spacer"));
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
}

function buildCode(row: ActiveRow): CodeParts {
  const scroll = el("div", "code-scroll");
  const code = el("ol", "code");
  const sensedIndex = row.hasBugSense ? (row.hunk.bug?.lineIndex ?? -1) : -1;
  const lines = row.hunk.lines.map((line, index) => buildReviewLine(line, index === sensedIndex));
  code.append(...lines);
  scroll.append(code);
  return { scroll, lines };
}

/** Builds the active hunk row; `update` walks the review cursor with guarded writes. */
export function buildActiveHunkRow(row: ActiveRow): RowView {
  const { hunk }: { hunk: EditorHunk } = row;
  const item = el("li", "hunk is-active");
  item.dataset["state"] = hunk.status;
  const path = resolveHunkFilePath(hunk);
  const stat = hunkDiffStat(hunk);
  const article = el("article");
  const { head, reviewCount } = buildHead(row, path, stat);
  const { scroll, lines } = buildCode(row);
  article.append(head, scroll);
  item.append(article);
  const update = (next: EditorRow): void => {
    if (next.kind !== "active") return;
    writeAttr(article, "aria-label", articleLabel(next, path, stat));
    const { checked, total } = reviewProgress(next.hunk);
    if (reviewCount) writeText(reviewCount, `${String(checked)}/${String(total)}`);
    lines.forEach((node, index) => {
      writeReviewLineState(node, lineReviewState(next, index));
    });
  };
  update(row);
  return { element: item, signature: row.signature, update };
}
