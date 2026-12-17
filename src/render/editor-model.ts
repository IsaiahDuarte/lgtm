/**
 * Pure row model for the virtualized hunk buffer: which rows exist, in what order, their pool keys and
 * rebuild signatures, trimmed to a hard live-`<li>` budget. DOM-free so it runs in Vitest (node).
 */
import type { BugType, EditorHunk, GitCommit } from "../core/domain-types";
import type { GameState } from "../core/state";
import { canAffordAiReview } from "./dock-review";
import {
  findActiveHunk,
  hunkHash,
  isUpgradeOwned,
  resolveHunkFilePath,
  visibleLineCount,
} from "./hunk-meta";
import type { HunkFlavor } from "./prompt-flavor";
import { buildPromptFlavorContext, resolveHunkFlavor } from "./prompt-flavor";

/** Hard cap on live `<li>` nodes inside `ol.hunks`, code lines included (engineering.md §9). */
export const MAX_LIVE_LIST_ITEMS = 40;
/** Most recent commits interleaved into the buffer. */
export const MAX_COMMIT_ROWS = 3;

/** Transient inline feedback after a review outcome (Eagle Eye catch or clean review). */
export type EditorNote =
  | {
      readonly kind: "caught";
      readonly hunkId: string;
      readonly bugType: BugType;
      readonly source: "review" | "skim";
      readonly xpEarned: number;
    }
  | { readonly kind: "clean"; readonly hunkId: string; readonly xpEarned: number };

interface RowBase {
  readonly key: string;
  readonly signature: string;
}

/** One pooled row of the hunk buffer. */
export type EditorRow =
  | (RowBase & { readonly kind: "summary"; readonly hunk: EditorHunk; readonly hash: string })
  | (RowBase & { readonly kind: "commit"; readonly commit: GitCommit })
  | (RowBase & {
      readonly kind: "active";
      readonly hunk: EditorHunk;
      readonly hasBugSense: boolean;
      readonly flavor: HunkFlavor;
      readonly outOfTokensForAiReview: boolean;
    })
  | (RowBase & {
      readonly kind: "streaming";
      readonly hunk: EditorHunk;
      readonly flavor: HunkFlavor;
    })
  | (RowBase & { readonly kind: "queued"; readonly hunk: EditorHunk })
  | (RowBase & { readonly kind: "note"; readonly note: EditorNote; readonly tell: string });

/** Render-local inputs that are not part of GameState. */
export interface EditorRowOptions {
  readonly note: EditorNote | null;
  readonly reducedMotion?: boolean;
  readonly isPostCatch?: boolean;
}

interface TimedRow {
  readonly timeSec: number;
  readonly row: EditorRow;
}

/** Live `<li>` nodes a row costs (its own `<li>` plus one per rendered code line). */
export function liveItemCost(row: EditorRow): number {
  if (row.kind === "active") return 1 + row.hunk.lines.length;
  if (row.kind === "streaming") return 1 + visibleLineCount(row.hunk);
  return 1;
}

function isSettled(hunk: EditorHunk): boolean {
  return hunk.status === "accepted" || hunk.status === "fixed";
}

function summaryRow(state: GameState, hunk: EditorHunk): TimedRow {
  const hash = hunkHash(state, hunk.id);
  const key = `h:${hunk.id}`;
  const row: EditorRow = {
    kind: "summary",
    key,
    signature: `${key}|${hunk.status}|${hash}`,
    hunk,
    hash,
  };
  return { timeSec: hunk.createdAtSec, row };
}

function commitRow(commit: GitCommit): TimedRow {
  const key = `c:${commit.hash}`;
  return { timeSec: commit.createdAtSec, row: { kind: "commit", key, signature: key, commit } };
}

function pastRows(state: GameState): EditorRow[] {
  const summaries = state.editor.hunks.filter(isSettled).map((hunk) => summaryRow(state, hunk));
  const commits = state.pipeline.gitHistory.slice(-MAX_COMMIT_ROWS).map(commitRow);
  return [...summaries, ...commits].sort((a, b) => a.timeSec - b.timeSec).map((timed) => timed.row);
}

function flavorForHunk(state: GameState, hunk: EditorHunk, options: EditorRowOptions): HunkFlavor {
  const path = resolveHunkFilePath(hunk);
  const ctx = buildPromptFlavorContext(state, hunk.id, hunk.ticketId, path, {
    reducedMotion: options.reducedMotion === true,
    isPostCatch: options.isPostCatch === true,
  });
  return resolveHunkFlavor(ctx);
}

function activeRow(state: GameState, hunk: EditorHunk, options: EditorRowOptions): EditorRow {
  const hasBugSense = isUpgradeOwned(state.upgrades.skills, "bug_sense");
  const key = `a:${hunk.id}`;
  const flags = `${hunk.status}|${String(hasBugSense)}|${String(hunk.lines.length)}`;
  return {
    kind: "active",
    key,
    signature: `${key}|${flags}`,
    hunk,
    hasBugSense,
    flavor: flavorForHunk(state, hunk, options),
    outOfTokensForAiReview: !canAffordAiReview(state),
  };
}

function pendingRow(
  state: GameState,
  hunk: EditorHunk,
  active: EditorHunk | undefined,
  options: EditorRowOptions,
): EditorRow | null {
  if (hunk === active) return activeRow(state, hunk, options);
  if (hunk.status === "streaming") {
    return {
      kind: "streaming",
      key: `s:${hunk.id}`,
      signature: `s:${hunk.id}`,
      hunk,
      flavor: flavorForHunk(state, hunk, options),
    };
  }
  if (hunk.status === "pending") {
    return { kind: "queued", key: `q:${hunk.id}`, signature: `q:${hunk.id}`, hunk };
  }
  return null;
}

function presentRows(state: GameState, options: EditorRowOptions): EditorRow[] {
  const rows: EditorRow[] = [];
  const active = findActiveHunk(state.editor.hunks);
  for (const hunk of state.editor.hunks) {
    const row = pendingRow(state, hunk, active, options);
    if (row) rows.push(row);
  }
  return rows;
}

function rowHunkId(row: EditorRow): string | null {
  return "hunk" in row ? row.hunk.id : null;
}

function noteRow(state: GameState, note: EditorNote): EditorRow {
  const hunk = state.editor.hunks.find((candidate) => candidate.id === note.hunkId);
  const tell = note.kind === "caught" ? (hunk?.bug?.tell ?? "") : "";
  const key = `n:${note.hunkId}`;
  return {
    kind: "note",
    key,
    signature: `${key}|${note.kind}|${String(note.xpEarned)}`,
    note,
    tell,
  };
}

function insertNote(
  state: GameState,
  past: EditorRow[],
  present: EditorRow[],
  note: EditorNote | null,
): EditorRow[] {
  const rows = [...past, ...present];
  if (note === null) return rows;
  const anchor = rows.findIndex((row) => rowHunkId(row) === note.hunkId);
  const index = anchor === -1 ? past.length : anchor + 1;
  rows.splice(index, 0, noteRow(state, note));
  return rows;
}

function dropIndex(rows: readonly EditorRow[]): number {
  const oldestPast = rows.findIndex((row) => row.kind === "summary" || row.kind === "commit");
  if (oldestPast !== -1) return oldestPast;
  return rows.findLastIndex((row) => row.kind !== "active");
}

function trimToBudget(rows: EditorRow[]): EditorRow[] {
  let total = rows.reduce((sum, row) => sum + liveItemCost(row), 0);
  while (total > MAX_LIVE_LIST_ITEMS) {
    const index = dropIndex(rows);
    const [removed] = index === -1 ? [] : rows.splice(index, 1);
    if (removed === undefined) break;
    total -= liveItemCost(removed);
  }
  return rows;
}

/** Ordered rows: settled hunks + commits (by time), the active hunk, then streaming/queued. */
export function buildEditorRows(state: GameState, options: EditorRowOptions): readonly EditorRow[] {
  const rows = insertNote(state, pastRows(state), presentRows(state, options), options.note);
  return trimToBudget(rows);
}

/** Stable signature of the whole row list; unchanged means no structural DOM work. */
export function rowListSignature(rows: readonly EditorRow[]): string {
  return rows.map((row) => row.signature).join("\n");
}
