/**
 * The hunk under judgement as a pure, readable diff card: ONE compact header row
 * (`ClaimForm.tsx +6 −0 · ✎ "You're absolutely right!"`, the Quill one-liner once per PR), state
 * chips (Bug Sense, Reviewing, Auto-scanned ✓), and crisp syntax-highlighted 44px review lines that
 * are tappable while pending or reviewing. No prompt echo, no token nag, no gestures.
 */
import type { EditorHunk } from "../core/domain-types";
import { el, icon } from "./dom";
import { buildCodeLine, buildReviewLine } from "./editor-code";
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

const LEADING_SPARKLE = /^[\s✦✧*]+/u;
const FIRST_SENTENCE = /^.*?[!.?](?=\s|$)/u;

/** Quill's reply trimmed to its first sentence, without the leading sparkle (`You're absolutely right!`). */
export function quillQuote(aiReply: string): string {
  const text = aiReply.replace(LEADING_SPARKLE, "").trim();
  return FIRST_SENTENCE.exec(text)?.[0] ?? text;
}

function articleLabel(row: ActiveRow, path: string, stat: DiffStat): string {
  if (row.hunk.status === "reviewing") {
    return `Reviewing ${path}. Tap the buggy line, or press Looks clean below.`;
  }
  const removed = stat.removed > 0 ? `, ${String(stat.removed)} removed` : "";
  const lead = `Hunk: ${path}, ${plural(stat.added, "line")} added${removed}.`;
  if (row.autoScanned) return `${lead} Auto-scanned. Press LGTM below.`;
  return `${lead} Press LGTM to ship, or Review to hunt for a bug.`;
}

function chip(className: string, iconId: string, label: string): HTMLSpanElement {
  const node = el("span", `chip ${className}`);
  node.append(icon(iconId), document.createTextNode(label));
  return node;
}

function buildHead(row: ActiveRow, path: string, stat: DiffStat): HTMLDivElement {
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
  if (row.hunk.status === "reviewing") head.append(chip("chip-info", "eye", "Reviewing"));
  if (row.autoScanned) head.append(chip("chip-ok chip-autoscan", "check", "Auto-scanned"));
  return head;
}

function buildCode(row: ActiveRow, actions: ActiveHunkActions): HTMLDivElement {
  const { hunk } = row;
  const scroll = el("div", "code-scroll");
  const code = el("ol", "code");
  const sensedIndex = row.hasBugSense ? (hunk.bug?.lineIndex ?? -1) : -1;
  hunk.lines.forEach((line, index) => {
    code.append(
      row.autoScanned
        ? buildCodeLine(line)
        : buildReviewLine(line, index, index === sensedIndex, () => {
            actions.tapLine(hunk.id, index);
          }),
    );
  });
  scroll.append(code);
  return scroll;
}

/** Builds the active hunk row (a readable diff card; review lines dispatch through `actions`). */
export function buildActiveHunkRow(row: ActiveRow, actions: ActiveHunkActions): RowView {
  const { hunk }: { hunk: EditorHunk } = row;
  const item = el("li", "hunk is-active");
  item.dataset["state"] = hunk.status;
  const path = resolveHunkFilePath(hunk);
  const stat = hunkDiffStat(hunk);
  const article = el("article");
  article.setAttribute("aria-label", articleLabel(row, path, stat));
  article.append(buildHead(row, path, stat), buildCode(row, actions));
  item.append(article);
  return { element: item, signature: row.signature };
}
