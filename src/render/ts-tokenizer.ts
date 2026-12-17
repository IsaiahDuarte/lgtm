/** Syntax role of a token on a single line of fake TypeScript (maps 1:1 to editor CSS classes). */
export type TsTokenKind =
  "keyword" | "function" | "type" | "string" | "number" | "comment" | "property" | "punct" | "text";

/** One highlighted slice of a line; concatenating every `text` reproduces the input exactly. */
export interface TsToken {
  readonly kind: TsTokenKind;
  readonly text: string;
}

const KEYWORDS: ReadonlySet<string> = new Set(
  (
    "abstract as async await break case catch class const continue declare default delete do " +
    "else export extends finally for from function get if implements import in instanceof " +
    "interface keyof let new of private protected public readonly return satisfies set " +
    "static super switch this throw try type typeof var void while yield"
  ).split(" "),
);

const TYPE_WORDS: ReadonlySet<string> = new Set(
  "any bigint boolean never number object string symbol unknown".split(" "),
);

const CONSTANT_WORDS: ReadonlySet<string> = new Set("true false null undefined NaN".split(" "));

const IDENT_START = /[A-Za-z_$]/;
const IDENT_REST = /[\w$]/;
const NUMBER_PATTERN = /^(?:0[xX][\da-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)n?/;
const PUNCT_CHARS = /[^\w$\s"'`]/;
const ALL_CAPS = /^[A-Z][A-Z\d_]+$/;

function scanWhile(text: string, start: number, pattern: RegExp): number {
  let end = start;
  while (end < text.length && pattern.test(text.charAt(end))) end += 1;
  return end;
}

function scanString(text: string, start: number): number {
  const quote = text.charAt(start);
  let end = start + 1;
  while (end < text.length && text.charAt(end) !== quote) {
    end += text.charAt(end) === "\\" ? 2 : 1;
  }
  return Math.min(text.length, end + 1);
}

function scanBlockComment(text: string, start: number): number {
  const close = text.indexOf("*/", start + 2);
  return close === -1 ? text.length : close + 2;
}

function lastSignificant(tokens: readonly TsToken[]): TsToken | undefined {
  for (let index = tokens.length - 1; index >= 0; index -= 1) {
    const token = tokens[index];
    if (token && token.text.trim() !== "") return token;
  }
  return undefined;
}

/** Keywords that are statement labels, never object keys, even right after `{` or `,`. */
const LABEL_KEYWORDS: ReadonlySet<string> = new Set(["case", "default"]);

function isMemberAccess(previous: TsToken | undefined): boolean {
  if (previous?.kind !== "punct") return false;
  return previous.text.endsWith(".") && !previous.text.endsWith("...");
}

function isObjectKey(word: string, nextChar: string, previous: TsToken | undefined): boolean {
  if (nextChar !== ":" || LABEL_KEYWORDS.has(word)) return false;
  return previous?.kind === "punct" && /[{,]$/.test(previous.text);
}

function classifyIdentifier(
  word: string,
  rest: string,
  previous: TsToken | undefined,
): TsTokenKind {
  const nextChar = rest.trimStart().charAt(0);
  if (isMemberAccess(previous)) return nextChar === "(" ? "function" : "property";
  if (isObjectKey(word, nextChar, previous)) return "property";
  if (KEYWORDS.has(word)) return "keyword";
  if (CONSTANT_WORDS.has(word) || ALL_CAPS.test(word)) return "number";
  if (TYPE_WORDS.has(word)) return "type";
  if (nextChar === "(") return "function";
  if (/^[A-Z]/.test(word)) return "type";
  return "text";
}

function nextToken(text: string, start: number, tokens: readonly TsToken[]): TsToken {
  const char = text.charAt(start);
  const pair = text.slice(start, start + 2);
  if (/\s/.test(char))
    return { kind: "text", text: text.slice(start, scanWhile(text, start, /\s/)) };
  if (pair === "//") return { kind: "comment", text: text.slice(start) };
  if (pair === "/*")
    return { kind: "comment", text: text.slice(start, scanBlockComment(text, start)) };
  if (char === '"' || char === "'" || char === "`") {
    return { kind: "string", text: text.slice(start, scanString(text, start)) };
  }
  const numberMatch = NUMBER_PATTERN.exec(text.slice(start));
  if (numberMatch && /\d/.test(char)) return { kind: "number", text: numberMatch[0] };
  if (IDENT_START.test(char)) {
    const end = scanWhile(text, start + 1, IDENT_REST);
    const word = text.slice(start, end);
    return { kind: classifyIdentifier(word, text.slice(end), lastSignificant(tokens)), text: word };
  }
  const end = Math.max(start + 1, scanPunct(text, start));
  return { kind: char === "\\" ? "text" : "punct", text: text.slice(start, end) };
}

function scanPunct(text: string, start: number): number {
  let end = start;
  while (end < text.length && PUNCT_CHARS.test(text.charAt(end))) {
    if (text.startsWith("//", end) || text.startsWith("/*", end)) break;
    end += 1;
  }
  return end;
}

/** Splits one line of TypeScript into lightweight highlight tokens (pure; no cross-line state). */
export function tokenizeTsLine(text: string): readonly TsToken[] {
  const tokens: TsToken[] = [];
  let index = 0;
  while (index < text.length) {
    const token = nextToken(text, index, tokens);
    tokens.push(token);
    index += token.text.length;
  }
  return tokens;
}
