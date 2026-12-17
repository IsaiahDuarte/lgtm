/** Builders for the quiet buffer rows: accepted summaries, commits, commit action, queued, notes. */
import type { EditorHunk } from "../core/domain-types";
import type { Dispatch } from "./view";
import { button, el, icon } from "./dom";
import type { EditorNote, EditorRow } from "./editor-model";
import type { RowView } from "./editor-list";
import type { DiffStat } from "./hunk-meta";
import {
  bugTypeLabel,
  findTicket,
  formatDiffStat,
  hunkDiffStat,
  resolveHunkFilePath,
  splitFilePath,
} from "./hunk-meta";

type RowOf<K extends EditorRow["kind"]> = Extract<EditorRow, { kind: K }>;

const SUMMARY_VERBS: Readonly<Record<"accepted" | "fixed", string>> = {
  accepted: "Accepted",
  fixed: "Fixed",
};

const NOTE_TITLES: Readonly<Record<"review" | "skim", string>> = {
  review: "Eagle Eye",
  skim: "Caught on skim",
};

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

function settledVerb(hunk: EditorHunk): string {
  return hunk.status === "fixed" ? SUMMARY_VERBS.fixed : SUMMARY_VERBS.accepted;
}

/** Accepted / fixed hunk: one 28px row (check + file + diffstat + hash). */
export function buildSummaryRow(row: RowOf<"summary">): RowView {
  const { hunk, hash } = row;
  const { name } = splitFilePath(resolveHunkFilePath(hunk));
  const stat = hunkDiffStat(hunk);
  const texts = formatDiffStat(stat);
  const item = el("li", "hunk");
  item.dataset["state"] = hunk.status;
  const summary = el("div", "hunk-row");
  summary.setAttribute(
    "aria-label",
    `${settledVerb(hunk)} ${name}, ${texts.added} ${texts.removed}, ${hash}`,
  );
  summary.append(
    icon("check"),
    el("span", "file", name),
    buildDiffStat(stat).element,
    el("span", "hash", hash),
  );
  item.append(summary);
  return { element: item, signature: row.signature };
}

/** Commit landed: commit glyph + hash + message (+ ticket number). */
export function buildCommitRow(row: RowOf<"commit">): RowView {
  const { commit } = row;
  const ticket = findTicket(commit.ticketId);
  const item = el("li", "commit-row");
  item.setAttribute("aria-label", `Commit ${commit.hash}: ${commit.message}`);
  item.append(
    icon("commit"),
    el("span", "hash", commit.hash),
    el("span", "msgtxt", commit.message),
  );
  if (ticket) item.append(el("span", "num", `#${String(ticket.number)}`));
  return { element: item, signature: row.signature };
}

/** Quiet manual commit action (hidden once the auto-commit tool is owned). */
export function buildCommitActionRow(row: RowOf<"commit-action">, dispatch: Dispatch): RowView {
  const item = el("li", "commit-action");
  const action = button("btn btn-ghost commit-btn");
  const hunks = `${String(row.count)} ${row.count === 1 ? "hunk" : "hunks"}`;
  action.setAttribute("aria-label", `Commit ${hunks}`);
  action.append(
    icon("commit", "icon-sm"),
    document.createTextNode("Commit"),
    el("span", "num", hunks),
  );
  action.addEventListener("click", () => {
    dispatch({ type: "CommitHunks" });
  });
  item.append(action);
  return { element: item, signature: row.signature };
}

/** A pending hunk waiting behind the active one: compact head only. */
export function buildQueuedRow(row: RowOf<"queued">): RowView {
  const path = resolveHunkFilePath(row.hunk);
  const item = el("li", "hunk is-queued");
  item.dataset["state"] = "pending";
  const head = el("div", "hunk-head");
  head.setAttribute("aria-label", `Queued hunk: ${path}`);
  head.append(
    buildFileLabel(path),
    buildDiffStat(hunkDiffStat(row.hunk)).element,
    el("span", "spacer"),
    el("span", "status", "queued"),
  );
  item.append(head);
  return { element: item, signature: row.signature };
}

function xpText(note: EditorNote): string {
  return `+${String(note.xpEarned)} XP`;
}

function buildCaughtAnnotation(
  note: Extract<EditorNote, { kind: "caught" }>,
  tell: string,
): HTMLDivElement {
  const annotation = el("div", "annot");
  annotation.setAttribute("role", "status");
  const title = el("span");
  title.append(
    el("b", "", NOTE_TITLES[note.source]),
    document.createTextNode(` · ${bugTypeLabel(note.bugType)}`),
  );
  annotation.append(icon("eye"), title, el("span", "chip chip-xp num", xpText(note)));
  if (tell) annotation.append(el("p", "", tell));
  return annotation;
}

function buildCleanNote(note: EditorNote): HTMLDivElement {
  const wrap = el("div", "hunk-note");
  wrap.setAttribute("role", "status");
  const text = el("span", "done-note");
  text.append(icon("check", "icon-sm"), document.createTextNode(`Clean · ${xpText(note)}`));
  wrap.append(text);
  return wrap;
}

/** Eagle Eye diagnostic row or the quiet "Clean · +N XP" note. */
export function buildNoteRow(row: RowOf<"note">): RowView {
  const item = el("li", "hunk-feedback");
  const { note } = row;
  item.append(
    note.kind === "caught" ? buildCaughtAnnotation(note, row.tell) : buildCleanNote(note),
  );
  return { element: item, signature: row.signature };
}
