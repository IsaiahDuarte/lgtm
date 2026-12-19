/** Builders for the quiet buffer pieces: diffstat, file label and compact queued hunk heads. */
import { el, srOnly } from "./dom";
import type { EditorRow } from "./editor-model";
import type { RowView } from "./editor-list";
import type { DiffStat } from "./hunk-meta";
import { formatDiffStat, hunkDiffStat, resolveHunkFilePath, splitFilePath } from "./hunk-meta";
import { appendHunkRiskAndLintHead, applyHunkRiskAttr } from "./v9-diff-risk";

type RowOf<K extends EditorRow["kind"]> = Extract<EditorRow, { kind: K }>;

/** `span.diffstat > span.a + span.d`, returning the spans for later guarded writes. */
export function buildDiffStat(stat: DiffStat): {
  readonly element: HTMLSpanElement;
  readonly added: HTMLSpanElement;
  readonly removed: HTMLSpanElement;
} {
  const texts = formatDiffStat(stat);
  const added = el("span", "a", texts.added);
  const removed = el("span", "d", texts.removed);
  const element = el("span", "diffstat");
  element.append(added, removed);
  return { element, added, removed };
}

/** `span.file > span.dir + name` for a hunk head. */
export function buildFileLabel(path: string): HTMLSpanElement {
  const { dir, name } = splitFilePath(path);
  const file = el("span", "file");
  if (dir) file.append(el("span", "dir", dir));
  file.append(document.createTextNode(name));
  return file;
}

/** A pending hunk waiting behind the active one: compact head only. */
export function buildQueuedRow(row: RowOf<"queued">): RowView {
  const path = resolveHunkFilePath(row.hunk);
  const item = el("li", "hunk is-queued");
  item.dataset["state"] = "pending";
  applyHunkRiskAttr(item, row.hunk);
  const head = el("div", "hunk-head");
  head.append(
    srOnly("Queued hunk: "),
    buildFileLabel(path),
    buildDiffStat(hunkDiffStat(row.hunk)).element,
    el("span", "spacer"),
  );
  appendHunkRiskAndLintHead(head, row.hunk);
  head.append(el("span", "status", "queued"));
  item.append(head);
  return { element: item, signature: row.signature };
}
