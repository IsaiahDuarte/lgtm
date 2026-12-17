/**
 * The hunk under judgement as a pure, readable diff card: 1-line Claude-style prompt echo, file
 * header (`+N −M`), 1-line sycophant AI reply whisper, crisp syntax-highlighted 44px review lines,
 * and a quiet free-tap fallback hint when out of tokens for AI Review. Everything collapses cleanly
 * into a 1-line summary row on settle. No gestures.
 */
import type { EditorHunk } from "../core/domain-types";
import { el, icon, writeHidden } from "./dom";
import { buildReviewLine } from "./editor-code";
import type { RowView } from "./editor-list";
import type { EditorRow } from "./editor-model";
import { buildDiffStat, buildFileLabel } from "./editor-rows";
import type { DiffStat } from "./hunk-meta";
import { hunkDiffStat, plural, resolveHunkFilePath } from "./hunk-meta";

type ActiveRow = Extract<EditorRow, { kind: "active" }>;

const OUT_OF_TOKENS_HINT = "Out of tokens — tap a buggy line free (+15 XP) or LGTM";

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
  return `${lead} Tap a line you think is buggy, or press LGTM or AI Review below.`;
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
  head.append(chip("chip-info chip-scan", "eye", row.flavor.scanLabel));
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
  const promptEcho = el("p", "hunk-prompt", row.flavor.userPrompt);
  const head = buildHead(row, path, stat);
  const tokenHint = el("p", "hunk-token-hint", OUT_OF_TOKENS_HINT);
  tokenHint.hidden = !row.outOfTokensForAiReview;
  article.append(promptEcho, head);
  if (hunk.status === "pending") {
    article.append(el("p", "hunk-reply", row.flavor.aiReply));
  }
  article.append(buildCode(row, actions), tokenHint);
  item.append(article);
  return {
    element: item,
    signature: row.signature,
    update(next) {
      if (next.kind === "active") writeHidden(tokenHint, !next.outOfTokensForAiReview);
    },
  };
}
