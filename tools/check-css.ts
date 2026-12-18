import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const MAX_CSS_LINES = 300;
export const TOKENS_CSS_PATH = "src/ui/tokens.css";

/**
 * Frozen line-count ceilings for pre-existing CSS files above the 300-line limit.
 * Missing files are ignored cleanly so future cleanups (e.g. removing career.css) do not break.
 */
export const MAX_LINES_ALLOWLIST: Readonly<Record<string, number>> = {
  "src/ui/tokens.css": 613,
  "src/ui/styles/takeover.css": 421,
  "src/ui/styles/takeover-events.css": 513,
};

/**
 * Frozen cap on pre-existing raw colour literal matches outside tokens.css.
 * src/ui/styles/dock.css lines 157-158 use #000 and rgb(0 0 0 / 0.22) for an alpha mask.
 */
export const RAW_COLOUR_ALLOWLIST: Readonly<Record<string, number>> = {
  "src/ui/styles/dock.css": 4,
};

const RAW_COLOUR_PATTERN = /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(|\boklch\s*\(/gi;

export interface RawColourMatch {
  readonly line: number;
  readonly literal: string;
}

export interface CssViolation {
  readonly file: string;
  readonly rule: "max-lines" | "no-raw-colour";
  readonly message: string;
  readonly line?: number;
}

export interface CssCheckOptions {
  readonly maxLines?: number;
  readonly maxLinesAllowlist?: Readonly<Record<string, number>>;
  readonly rawColourAllowlist?: Readonly<Record<string, number>>;
  readonly tokensPath?: string;
}

export interface CssCheckResult {
  readonly scannedFiles: readonly string[];
  readonly violations: readonly CssViolation[];
}

function getAllowlistCap(
  allowlist: Readonly<Record<string, number>>,
  relPath: string,
): number | undefined {
  return Object.hasOwn(allowlist, relPath) ? allowlist[relPath] : undefined;
}

function collectCssFiles(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    const stats = statSync(fullPath);
    if (stats.isDirectory()) {
      collectCssFiles(fullPath, out);
      continue;
    }
    if (extname(entry) === ".css") {
      out.push(fullPath);
    }
  }
}

/** Counts physical lines in a CSS file (matches `wc -l` for LF/CRLF files). */
export function countCssLines(content: string): number {
  if (content.length === 0) {
    return 0;
  }
  const trimmed = content.endsWith("\n") ? content.replace(/\r?\n$/, "") : content;
  return trimmed.split(/\r?\n/).length;
}

/** Strips CSS block comments while preserving line breaks so line numbers remain accurate. */
export function stripCssComments(content: string): string {
  return content.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\r\n]/g, " "));
}

/** Finds all raw colour literal tokens (#hex, rgb/rgba, hsl/hsla, oklch) outside comments. */
export function findRawColourLiterals(content: string): readonly RawColourMatch[] {
  const stripped = stripCssComments(content);
  const lines = stripped.split(/\r?\n/);
  const matches: RawColourMatch[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const lineText = lines[index] ?? "";
    for (const match of lineText.matchAll(RAW_COLOUR_PATTERN)) {
      matches.push({ line: index + 1, literal: match[0] });
    }
  }
  return matches;
}

function checkFileLineLimit(
  relPath: string,
  content: string,
  maxLines: number,
  allowlist: Readonly<Record<string, number>>,
): CssViolation | undefined {
  const lineCount = countCssLines(content);
  const frozenCap = getAllowlistCap(allowlist, relPath);
  const limit = frozenCap ?? maxLines;
  if (lineCount <= limit) {
    return undefined;
  }
  const suffix =
    frozenCap !== undefined
      ? `exceeds frozen allowlist cap of ${String(frozenCap)}`
      : `exceeds ${String(maxLines)}-line limit`;
  return {
    file: relPath,
    rule: "max-lines",
    message: `${relPath}: ${String(lineCount)} lines ${suffix}`,
  };
}

function checkFileRawColours(
  relPath: string,
  content: string,
  tokensPath: string,
  allowlist: Readonly<Record<string, number>>,
): readonly CssViolation[] {
  if (relPath === tokensPath) {
    return [];
  }
  const matches = findRawColourLiterals(content);
  const allowed = getAllowlistCap(allowlist, relPath) ?? 0;
  if (matches.length <= allowed) {
    return [];
  }
  if (allowed > 0) {
    const details = matches.map((item) => `L${String(item.line)}:${item.literal}`).join(", ");
    return [
      {
        file: relPath,
        rule: "no-raw-colour",
        message: `${relPath}: ${String(matches.length)} raw colour literal(s) exceeds frozen allowlist cap of ${String(allowed)} (${details})`,
      },
    ];
  }
  return matches.map((item) => ({
    file: relPath,
    rule: "no-raw-colour",
    line: item.line,
    message: `${relPath}:${String(item.line)}: raw colour literal "${item.literal}" is forbidden outside ${tokensPath}`,
  }));
}

/** Scans all `src/**\/*.css` files under `rootDir` against line-count and raw-colour guardrails. */
export function checkCssFiles(rootDir: string, options: CssCheckOptions = {}): CssCheckResult {
  const srcDir = resolve(rootDir, "src");
  if (!existsSync(srcDir)) {
    throw new Error(`CSS source directory does not exist: ${srcDir}`);
  }
  const maxLines = options.maxLines ?? MAX_CSS_LINES;
  const maxLinesAllowlist = options.maxLinesAllowlist ?? MAX_LINES_ALLOWLIST;
  const rawColourAllowlist = options.rawColourAllowlist ?? RAW_COLOUR_ALLOWLIST;
  const tokensPath = options.tokensPath ?? TOKENS_CSS_PATH;

  const files: string[] = [];
  collectCssFiles(srcDir, files);
  files.sort((a, b) => a.localeCompare(b));

  const scannedFiles: string[] = [];
  const violations: CssViolation[] = [];
  for (const filePath of files) {
    const relPath = relative(rootDir, filePath).replaceAll("\\", "/");
    scannedFiles.push(relPath);
    const content = readFileSync(filePath, "utf8");
    const lineViolation = checkFileLineLimit(relPath, content, maxLines, maxLinesAllowlist);
    if (lineViolation !== undefined) {
      violations.push(lineViolation);
    }
    violations.push(...checkFileRawColours(relPath, content, tokensPath, rawColourAllowlist));
  }
  return { scannedFiles, violations };
}

/** CLI entrypoint for `npm run check:css`. Returns true when all CSS guardrails pass. */
export function runCssCheck(rootDir: string = resolve(import.meta.dirname, "..")): boolean {
  const result = checkCssFiles(rootDir);
  if (result.violations.length > 0) {
    console.error(`[check:css] FAIL (${String(result.violations.length)} violation(s)):`);
    for (const violation of result.violations) {
      console.error(`  - [${violation.rule}] ${violation.message}`);
    }
    return false;
  }
  console.log(
    `[check:css] PASS: scanned ${String(result.scannedFiles.length)} CSS files (<= ${String(MAX_CSS_LINES)} lines, zero unallowlisted raw colours).`,
  );
  return true;
}

const isDirectEntry =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  const ok = runCssCheck();
  if (!ok) {
    process.exitCode = 1;
  }
}
