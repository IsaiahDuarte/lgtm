/**
 * V9 §2 Risk-Tagged Diff + Collapsed Unchanged/Boilerplate Lines & §5 Lint Stamp helpers.
 * Pure partitioning helpers run in Vitest (node); DOM helpers attach risk attributes, head chips,
 * and user-expanded fold rows aligned to the `.ln` grid.
 */
import type { CodeLine, EditorHunk, HunkRiskTag } from "../core/domain-types";
import { button, el, icon, srOnly, writeAttr, writeHidden } from "./dom";

const TRIVIAL_LINE_PATTERN =
  /^(?:\/\/.*|\/\*.*\*\/|[{}()[\];,]+|return\s*\(?|<\/[A-Za-z0-9_-]+>|export\s+type\s+.*|import\s+type\s+.*)$/;

const MIN_FOLD_RUN = 2;
const MAX_COLLAPSED_BOILERPLATE_STEPS = 2;
const MAX_COLLAPSED_LOGIC_STEPS = 3;
const MAX_COLLAPSED_RISKY_STEPS = 4;

export type HunkCodeSegment =
  | { readonly kind: "line"; readonly index: number; readonly line: CodeLine }
  | {
      readonly kind: "fold";
      readonly id: string;
      readonly indices: readonly number[];
      readonly lines: readonly CodeLine[];
    };

export interface PartitionedHunkCode {
  readonly segments: readonly HunkCodeSegment[];
  readonly foldedIndices: ReadonlySet<number>;
}

/** True when a line can collapse into an unchanged/boilerplate fold row (never Bug Sense or risky logic). */
export function isFoldableDiffLine(
  line: CodeLine,
  riskTag: HunkRiskTag | undefined,
  isSensed: boolean,
): boolean {
  if (isSensed) return false;
  if (line.kind === "context") return true;
  if (riskTag === "risky") return false;
  const trimmed = line.text.trim();
  return trimmed.length === 0 || TRIVIAL_LINE_PATTERN.test(trimmed);
}

function flushRun(
  hunkId: string,
  run: readonly { readonly index: number; readonly line: CodeLine }[],
  foldSeq: number,
  segments: HunkCodeSegment[],
  foldedIndices: Set<number>,
): number {
  if (run.length < MIN_FOLD_RUN) {
    for (const item of run) segments.push({ kind: "line", index: item.index, line: item.line });
    return foldSeq;
  }
  const nextSeq = foldSeq + 1;
  const indices = run.map((item) => item.index);
  for (const idx of indices) foldedIndices.add(idx);
  segments.push({
    kind: "fold",
    id: `fold-${hunkId}-${String(nextSeq)}`,
    indices,
    lines: run.map((item) => item.line),
  });
  return nextSeq;
}

function pickKeepIndex(lines: readonly CodeLine[]): number {
  const nonContext = lines.findIndex((line) => line.kind !== "context");
  return nonContext >= 0 ? nonContext : 0;
}

/** Splits hunk lines into visible lines and user-expandable fold runs (always keeping >= 1 line visible). */
export function partitionHunkCode(
  hunkId: string,
  lines: readonly CodeLine[],
  riskTag: HunkRiskTag | undefined,
  sensedIndex: number,
  collapseEnabled: boolean,
): PartitionedHunkCode {
  if (!collapseEnabled || lines.length < MIN_FOLD_RUN + 1) {
    return {
      segments: lines.map((line, index) => ({ kind: "line", index, line })),
      foldedIndices: new Set(),
    };
  }
  const foldable = lines.map((line, idx) => isFoldableDiffLine(line, riskTag, idx === sensedIndex));
  if (foldable.every(Boolean)) foldable[pickKeepIndex(lines)] = false;

  const segments: HunkCodeSegment[] = [];
  const foldedIndices = new Set<number>();
  let run: { readonly index: number; readonly line: CodeLine }[] = [];
  let foldSeq = 0;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line === undefined) continue;
    if (foldable[index] === true) {
      run.push({ index, line });
    } else {
      foldSeq = flushRun(hunkId, run, foldSeq, segments, foldedIndices);
      run = [];
      segments.push({ kind: "line", index, line });
    }
  }
  flushRun(hunkId, run, foldSeq, segments, foldedIndices);
  return { segments, foldedIndices };
}

function isTrivialBoilerplateLine(line: CodeLine): boolean {
  if (line.kind === "context") return true;
  const trimmed = line.text.trim();
  return trimmed.length === 0 || TRIVIAL_LINE_PATTERN.test(trimmed);
}

function maxCollapsedStepsForTag(riskTag: HunkRiskTag): number {
  if (riskTag === "boilerplate") return MAX_COLLAPSED_BOILERPLATE_STEPS;
  if (riskTag === "risky") return MAX_COLLAPSED_RISKY_STEPS;
  return MAX_COLLAPSED_LOGIC_STEPS;
}

function evenlySpacedSubset(indices: readonly number[], maxCount: number): readonly number[] {
  if (indices.length <= maxCount) return indices;
  if (maxCount <= 1) return indices[0] !== undefined ? [indices[0]] : [];
  const out: number[] = [];
  const lastIdx = indices.length - 1;
  for (let slot = 0; slot < maxCount; slot += 1) {
    const value = indices[Math.round((slot * lastIdx) / (maxCount - 1))];
    if (value !== undefined && !out.includes(value)) out.push(value);
  }
  return out;
}

/**
 * Mirrors core's `computeReviewableLineIndices` + `advanceCollapsedReviewCursor` counts so dock
 * `Review N/M`, `Reviewing N/M` chip, and `articleLabel` match `ReviewLineChecked` exactly.
 */
export function computeCollapsedReviewProgress(hunk: EditorHunk): {
  readonly checked: number;
  readonly total: number;
} {
  if (hunk.lines.length === 0) return { checked: 0, total: 0 };
  const substantive: number[] = [];
  const changed: number[] = [];
  for (let idx = 0; idx < hunk.lines.length; idx += 1) {
    const line = hunk.lines[idx];
    if (line === undefined) continue;
    if (line.kind !== "context") changed.push(idx);
    if (!isTrivialBoilerplateLine(line)) substantive.push(idx);
  }
  const candidates = substantive.length > 0 ? substantive : changed;
  const reviewable =
    candidates.length === 0
      ? [0]
      : evenlySpacedSubset(candidates, maxCollapsedStepsForTag(hunk.riskTag ?? "logic"));
  const rawChecked = Math.max(0, Math.min(hunk.lines.length, hunk.reviewedLines ?? 0));
  const checked = reviewable.filter((idx) => idx < rawChecked).length;
  return { checked, total: reviewable.length };
}

/** First non-folded line index at or after `checked` so the review cursor skips folded runs. */
export function firstScanIndex(
  totalLines: number,
  checked: number,
  foldedIndices: ReadonlySet<number>,
): number {
  for (let index = Math.max(0, checked); index < totalLines; index += 1) {
    if (!foldedIndices.has(index)) return index;
  }
  return checked;
}

/** Line index stamped with `data-lint="fixed"` when a Teach-the-Bot rule auto-fixed the hunk. */
export function lintFixedLineIndex(hunk: EditorHunk): number {
  if (!hunk.autoFixedByRule || hunk.lines.length === 0) return -1;
  const changed = hunk.lines.findIndex((line) => line.kind !== "context");
  return changed >= 0 ? changed : 0;
}

/** Sets `data-risk` on a `.hunk` container only when a V9 risk tag is present (never at t=0). */
export function applyHunkRiskAttr(item: HTMLElement, hunk: EditorHunk): void {
  if (hunk.riskTag !== undefined) writeAttr(item, "data-risk", hunk.riskTag);
}

function buildRiskHeadCue(riskTag: HunkRiskTag): HTMLElement {
  if (riskTag === "risky") {
    const chip = el("span", "chip chip-danger risk-tag");
    chip.setAttribute("aria-label", "Risky change");
    chip.append(icon("alert"), el("span", "risk-tag-lbl", "Risky"));
    return chip;
  }
  return srOnly(riskTag === "boilerplate" ? "Boilerplate change" : "Logic change");
}

function buildLintChip(): HTMLSpanElement {
  const chip = el("span", "chip chip-lint");
  chip.setAttribute("aria-label", "Auto-fixed by lint, 1 fix");
  chip.append(
    icon("wrench"),
    el("span", "chip-lint-lbl", "lint"),
    document.createTextNode(" "),
    el("span", "num", "1"),
  );
  return chip;
}

/** Appends V9 risk tag (visible on risky, sr-only otherwise) and §5 lint stamp to `.hunk-head`. */
export function appendHunkRiskAndLintHead(head: HTMLElement, hunk: EditorHunk): void {
  if (hunk.riskTag !== undefined) head.append(buildRiskHeadCue(hunk.riskTag));
  if (hunk.autoFixedByRule) head.append(buildLintChip());
}

/** Builds a user-expandable `.ln-fold` row + hidden `.ln-fold-body` holding collapsed lines. */
export function buildFoldRow(foldId: string, lineNodes: readonly HTMLLIElement[]): HTMLLIElement {
  const row = el("li", "ln-fold-row");
  const toggle = button("ln ln-fold");
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-controls", foldId);
  const gutter = el("span", "no");
  gutter.append(icon("chev-down"));
  const sign = el("span", "sg");
  const count = lineNodes.length;
  const label = `+${String(count)} unchanged / boilerplate ${count === 1 ? "line" : "lines"}`;
  const src = el("span", "src", label);
  toggle.append(gutter, sign, src);

  const body = el("ol", "ln-fold-body");
  body.id = foldId;
  body.hidden = true;
  body.append(...lineNodes);

  toggle.addEventListener("click", () => {
    const nextExpanded = toggle.getAttribute("aria-expanded") !== "true";
    writeAttr(toggle, "aria-expanded", nextExpanded ? "true" : "false");
    writeHidden(body, !nextExpanded);
  });

  row.append(toggle, body);
  return row;
}
