/**
 * Syntax-highlighted diff lines for the Review Queue, using the editor's line markup
 * (`.ln add|del|context > .no + .sg + .src`) so editor-code.css colours and 44px review rows apply.
 */
import type { CodeLine, CodeLineKind } from "../core/domain-types";
import { button, el } from "./dom";
import { tokenizeTsLine } from "./ts-tokenizer";
import type { TsTokenKind } from "./ts-tokenizer";

const TOKEN_CLASS: Readonly<Record<TsTokenKind, string>> = {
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

const LINE_CLASS: Readonly<Record<CodeLineKind, string>> = {
  add: "add",
  remove: "del",
  context: "context",
};

const LINE_SIGN: Readonly<Record<CodeLineKind, string>> = {
  add: "+",
  remove: "−",
  context: " ",
};

/** `span.src` with one span per highlighted token (plain text stays a bare text node). */
export function buildSourceSpan(text: string): HTMLSpanElement {
  const src = el("span", "src");
  for (const token of tokenizeTsLine(text)) {
    const className = TOKEN_CLASS[token.kind];
    src.append(className ? el("span", className, token.text) : document.createTextNode(token.text));
  }
  return src;
}

/** A 44px review row: tapping it flags that line as the bug. */
export function buildLineButton(line: CodeLine, onTap: () => void): HTMLButtonElement {
  const row = button(`ln ${LINE_CLASS[line.kind]}`);
  const shown = line.text.trim() === "" ? "blank line" : line.text.trim();
  row.setAttribute("aria-label", `Line ${String(line.lineNumber)}: ${shown}. Flag as the bug.`);
  row.append(
    el("span", "no", String(line.lineNumber)),
    el("span", "sg", LINE_SIGN[line.kind]),
    buildSourceSpan(line.text),
  );
  row.addEventListener("click", onTap);
  return row;
}

/** `ol.code` of review rows; `onLine` receives the tapped line's index into `lines`. */
export function buildReviewLines(
  lines: readonly CodeLine[],
  onLine: (lineIndex: number) => void,
): HTMLOListElement {
  const list = el("ol", "code");
  lines.forEach((line, lineIndex) => {
    const item = el("li");
    item.append(
      buildLineButton(line, () => {
        onLine(lineIndex);
      }),
    );
    list.append(item);
  });
  return list;
}
