/**
 * DOM builders for syntax-highlighted diff lines (`li.ln`). Lines are never buttons: the active
 * hunk's rows carry a hidden gutter ✓ and line-by-line review state attributes instead.
 */
import type { CodeLine } from "../core/domain-types";
import { el, icon, srOnly, writeAttr } from "./dom";
import { lineClass, lineSign } from "./hunk-meta";
import type { TsTokenKind } from "./ts-tokenizer";
import { tokenizeTsLine } from "./ts-tokenizer";

const TOKEN_CLASSES: Readonly<Record<TsTokenKind, string>> = {
  keyword: "k",
  function: "f",
  type: "t",
  string: "s",
  number: "n",
  comment: "c",
  property: "pp",
  punct: "p",
  text: "",
};

/** How a line is decorated beyond its diff kind. */
export interface LineDecoration {
  /** Bug Sense heat on the suspicious line (skill owned and this is the bug line). */
  readonly isSensed: boolean;
  /** Streaming caret on the last visible line. */
  readonly isTyping: boolean;
}

const PLAIN: LineDecoration = { isSensed: false, isTyping: false };

/** Builds the `.src` span with one span per highlighted token (plain text nodes for `text`). */
export function buildSource(text: string): HTMLSpanElement {
  const source = el("span", "src");
  for (const token of tokenizeTsLine(text)) {
    const className = TOKEN_CLASSES[token.kind];
    source.append(
      className ? el("span", className, token.text) : document.createTextNode(token.text),
    );
  }
  return source;
}

function buildGutter(line: CodeLine, isSensed: boolean): HTMLSpanElement {
  const gutter = el("span", "no");
  if (isSensed) gutter.append(icon("flame"));
  gutter.append(document.createTextNode(String(line.lineNumber)));
  if (isSensed) gutter.append(srOnly(" Bug Sense: suspicious line"));
  return gutter;
}

function fillLine(node: HTMLElement, line: CodeLine, decoration: LineDecoration): void {
  node.className = `ln ${lineClass(line.kind)}`;
  if (decoration.isSensed) node.classList.add("sense");
  if (decoration.isTyping) node.classList.add("typing");
  node.append(
    buildGutter(line, decoration.isSensed),
    el("span", "sg", lineSign(line.kind)),
    buildSource(line.text),
  );
}

/** A read-only diff line: `li.ln add|del|context`. */
export function buildCodeLine(line: CodeLine, decoration: LineDecoration = PLAIN): HTMLLIElement {
  const item = el("li");
  fillLine(item, line, decoration);
  return item;
}

/** Where a line stands in a line-by-line review. */
export type ReviewLineState = "checked" | "scanning" | "unchecked";

function buildCheckMark(): HTMLSpanElement {
  const mark = el("span", "ck");
  mark.append(icon("check"), srOnly("Checked. "));
  return mark;
}

function buildLintMark(): HTMLSpanElement {
  const mark = el("span", "lint-ico");
  mark.append(icon("wrench"), srOnly("Auto-fixed by lint. "));
  return mark;
}

/** An active-hunk line: `li.ln` with a gutter ✓ that shows once `data-checked="true"`. */
export function buildReviewLine(
  line: CodeLine,
  isSensed: boolean,
  isLintFixed = false,
): HTMLLIElement {
  const item = buildCodeLine(line, { isSensed, isTyping: false });
  const gutter = item.querySelector(".no");
  if (isLintFixed) {
    item.dataset["lint"] = "fixed";
    gutter?.prepend(buildLintMark());
  }
  gutter?.prepend(buildCheckMark());
  return item;
}

/** Guarded write of a line's review state (`data-checked` / `data-scanning-line`). */
export function writeReviewLineState(node: Element, state: ReviewLineState): void {
  writeAttr(node, "data-checked", state === "checked" ? "true" : null);
  writeAttr(node, "data-scanning-line", state === "scanning" ? "true" : null);
}
