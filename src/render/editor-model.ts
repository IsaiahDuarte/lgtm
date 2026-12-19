/**
 * Pure row model for the hunk buffer: ONLY the live work — the hunk under judgement, the one
 * streaming in, and compact queued heads. No history pileup (settled hunks and commits leave the
 * editor; the Conveyor and PR card own progress). Trimmed to a hard live-`<li>` budget.
 * DOM-free so it runs in Vitest (node).
 */
import type { EditorHunk } from "../core/domain-types";
import { selectAct1AutomationView } from "../core/selectors/v9-selectors";
import type { GameState } from "../core/state";
import { findActiveHunk, isUpgradeOwned, resolveHunkFilePath, visibleLineCount } from "./hunk-meta";
import type { HunkFlavor } from "./prompt-flavor";
import { buildPromptFlavorContext, resolveHunkFlavor } from "./prompt-flavor";

/** Hard cap on live `<li>` nodes inside `ol.hunks`, code lines included (engineering.md §9). */
export const MAX_LIVE_LIST_ITEMS = 40;

interface RowBase {
  readonly key: string;
  readonly signature: string;
}

/** One pooled row of the hunk buffer. */
export type EditorRow =
  | (RowBase & {
      readonly kind: "active";
      readonly hunk: EditorHunk;
      readonly hasBugSense: boolean;
      readonly flavor: HunkFlavor;
      /** Quill's one-liner shows once per PR (on its first change only). */
      readonly showFlavor: boolean;
      /** Auto-Scan already reviewed this hunk: chip on the card, only LGTM in the dock. */
      readonly autoScanned: boolean;
      /** V9 §2: collapse runs of unchanged / boilerplate lines into a `.ln-fold` row. */
      readonly collapsedBoilerplateReview: boolean;
    })
  | (RowBase & {
      readonly kind: "streaming";
      readonly hunk: EditorHunk;
      readonly flavor: HunkFlavor;
    })
  | (RowBase & { readonly kind: "queued"; readonly hunk: EditorHunk });

/** Render-local inputs that are not part of GameState. */
export interface EditorRowOptions {
  readonly reducedMotion?: boolean;
  readonly isPostCatch?: boolean;
  readonly uncensored?: boolean;
}

/** Live `<li>` nodes a row costs (its own `<li>` plus one per rendered code line). */
export function liveItemCost(row: EditorRow): number {
  if (row.kind === "active") return 1 + row.hunk.lines.length;
  if (row.kind === "streaming") return 1 + visibleLineCount(row.hunk);
  return 1;
}

function flavorForHunk(state: GameState, hunk: EditorHunk, options: EditorRowOptions): HunkFlavor {
  const path = resolveHunkFilePath(hunk);
  const ctx = buildPromptFlavorContext(state, hunk.id, hunk.ticketId, path, {
    reducedMotion: options.reducedMotion === true,
    isPostCatch: options.isPostCatch === true,
    uncensored: options.uncensored === true,
  });
  return resolveHunkFlavor(ctx);
}

/** True while the active PR has no judged change yet (its first hunk carries the flavour line). */
export function isFirstChangeOfPr(state: GameState): boolean {
  return (
    state.sprint.hunksCommittedInTicket === 0 && state.editor.hunksAcceptedSinceLastCommit === 0
  );
}

function activeRow(state: GameState, hunk: EditorHunk, options: EditorRowOptions): EditorRow {
  const hasBugSense = isUpgradeOwned(state.upgrades.skills, "bug_sense");
  const key = `a:${hunk.id}`;
  const autoScanned = hunk.status === "pending" && hunk.reviewedByPlayer;
  const showFlavor = isFirstChangeOfPr(state);
  const collapsedBoilerplateReview = selectAct1AutomationView(state).collapsedBoilerplateReview;
  const flags = [
    hunk.status,
    hasBugSense,
    hunk.lines.length,
    autoScanned,
    showFlavor,
    hunk.riskTag ?? "",
    hunk.autoFixedByRule ?? "",
    collapsedBoilerplateReview,
  ].join("|");
  return {
    kind: "active",
    key,
    signature: `${key}|${flags}`,
    hunk,
    hasBugSense,
    flavor: flavorForHunk(state, hunk, options),
    showFlavor,
    autoScanned,
    collapsedBoilerplateReview,
  };
}

function liveRow(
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

function trimToBudget(rows: EditorRow[]): EditorRow[] {
  let total = rows.reduce((sum, row) => sum + liveItemCost(row), 0);
  while (total > MAX_LIVE_LIST_ITEMS) {
    const index = rows.findLastIndex((row) => row.kind !== "active");
    const [removed] = index === -1 ? [] : rows.splice(index, 1);
    if (removed === undefined) break;
    total -= liveItemCost(removed);
  }
  return rows;
}

/** Ordered live rows: the active hunk, then streaming / queued hunks (no settled history). */
export function buildEditorRows(state: GameState, options: EditorRowOptions): readonly EditorRow[] {
  const active = findActiveHunk(state.editor.hunks);
  const rows: EditorRow[] = [];
  for (const hunk of state.editor.hunks) {
    const row = liveRow(state, hunk, active, options);
    if (row) rows.push(row);
  }
  return trimToBudget(rows);
}

/** Stable signature of the whole row list; unchanged means no structural DOM work. */
export function rowListSignature(rows: readonly EditorRow[]): string {
  return rows.map((row) => row.signature).join("\n");
}
