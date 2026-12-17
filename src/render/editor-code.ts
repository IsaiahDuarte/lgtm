/** DOM builders for syntax-highlighted diff lines (static `li.ln` and 44px review `button.ln`). */
import type { CodeLine } from "../core/domain-types";
import { el, icon, srOnly } from "./dom";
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

/** A tappable review line: `li > button.ln[data-line]` (44px), tapping reports the line index. */
export function buildReviewLine(
  line: CodeLine,
  lineIndex: number,
  isSensed: boolean,
  onTap: () => void,
): HTMLLIElement {
  const item = el("li");
  const control = el("button");
  control.type = "button";
  const hint = isSensed ? ", Bug Sense: suspicious line" : "";
  control.setAttribute(
    "aria-label",
    `Line ${String(line.lineNumber)}${hint}: ${line.text.trim() || "blank"}`,
  );
  fillLine(control, line, { isSensed, isTyping: false });
  control.dataset["line"] = String(lineIndex);
  control.addEventListener("click", onTap);
  item.append(control);
  return item;
}
