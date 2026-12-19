import type { V1UpgradeDef as UpgradeDef, V1UpgradeEffectKind } from "../core/content/catalog";
import type { SquawkLineDef, UpgradeCopyDef } from "../core/content/schemas";
import type { SquawkTemplateVars } from "../core/squawk-types";

const THOUSAND = 1000;
const EXPONENT_THRESHOLD = 1e36;
const SIG_FIGS = 3;
const BADGE_CAP = 99;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
const PERCENT = 100;
const HOURS_PER_DAY = 24;
const NOON_HOUR = 12;

/** In-game day length (mirrors core DAY_DURATION_SEC, ~6 min per spec-v1.md §6a). */
export const DAY_LENGTH_SEC = 360;
/** dayTimeSec 0 maps to 9:00am: the run starts at the beginning of a workday. */
export const DAY_START_HOUR = 9;

const SUFFIXES = ["K", "M", "B", "T", "Qa", "Qi", "Sx", "Sp", "Oc", "No", "Dc"] as const;

const integerFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

function formatSuffixed(abs: number): string {
  let tier = Math.floor(Math.log10(abs) / SIG_FIGS);
  let scaled = abs / THOUSAND ** tier;
  // Rounding to 3 significant figures can carry into the next tier (999.95K → 1.00M).
  if (Number(scaled.toPrecision(SIG_FIGS)) >= THOUSAND) {
    tier += 1;
    scaled = abs / THOUSAND ** tier;
  }
  const suffix = SUFFIXES[tier - 1];
  if (suffix === undefined) return formatExponent(abs);
  return `${scaled.toPrecision(SIG_FIGS)}${suffix}`;
}

function formatExponent(abs: number): string {
  const [mantissa = "0", exponent = "0"] = abs.toExponential(SIG_FIGS - 1).split("e");
  return `${mantissa}e${exponent.replace("+", "")}`;
}

/**
 * Formats a game number (design-system.md §8): `< 1,000` integer with separators, `≥ 1,000` 3 significant
 * figures with K..Dc, `≥ 1e36` mantissa + exponent (`1.00e36`).
 */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  if (abs < THOUSAND) return `${sign}${integerFormat.format(Math.floor(abs))}`;
  if (abs >= EXPONENT_THRESHOLD) return `${sign}${formatExponent(abs)}`;
  return `${sign}${formatSuffixed(abs)}`;
}

/** Formats a dollar amount with its glyph (`$41.2K`, `-$12`). */
export function formatDollars(value: number): string {
  const text = formatNumber(value);
  return text.startsWith("-") ? `-$${text.slice(1)}` : `$${text}`;
}

/** Formats a per-second rate as a signed per-minute income label (`+$1.30K/min`). */
export function formatRatePerMin(perSec: number, glyph = "$"): string {
  const perMin = perSec * SECONDS_PER_MINUTE;
  const sign = perMin < 0 ? "-" : "+";
  return `${sign}${glyph}${formatNumber(Math.abs(perMin))}/min`;
}

/** Formats an unread/affordable badge count, capped at `99+`; empty for zero. */
export function formatBadge(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return "";
  if (count > BADGE_CAP) return `${String(BADGE_CAP)}+`;
  return String(Math.floor(count));
}

function dayMinutes(dayTimeSec: number): number {
  const dayFraction =
    (((dayTimeSec % DAY_LENGTH_SEC) + DAY_LENGTH_SEC) % DAY_LENGTH_SEC) / DAY_LENGTH_SEC;
  return Math.floor((DAY_START_HOUR + dayFraction * HOURS_PER_DAY) * SECONDS_PER_MINUTE);
}

/** In-game hour of day (0–23) for a dayTimeSec value. */
export function dayHour(dayTimeSec: number): number {
  return Math.floor(dayMinutes(dayTimeSec) / SECONDS_PER_MINUTE) % HOURS_PER_DAY;
}

/** Maps in-game day seconds to a 12-hour clock label (`9:00am`, `3:12am`). */
export function formatDayClock(dayTimeSec: number): string {
  const totalMinutes = dayMinutes(dayTimeSec);
  const hour24 = Math.floor(totalMinutes / SECONDS_PER_MINUTE) % HOURS_PER_DAY;
  const minutes = totalMinutes % SECONDS_PER_MINUTE;
  const hour12 = hour24 % NOON_HOUR === 0 ? NOON_HOUR : hour24 % NOON_HOUR;
  const meridiem = hour24 < NOON_HOUR ? "am" : "pm";
  return `${String(hour12)}:${String(minutes).padStart(2, "0")}${meridiem}`;
}

/** Formats a countdown in whole seconds, rounding up (`0:38`, `1:02`, `1:00:05`). */
export function formatCountdown(sec: number): string {
  const total = Number.isFinite(sec) ? Math.max(0, Math.ceil(sec)) : 0;
  const hours = Math.floor(total / SECONDS_PER_HOUR);
  const minutes = Math.floor((total % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  const seconds = String(total % SECONDS_PER_MINUTE).padStart(2, "0");
  if (hours > 0) return `${String(hours)}:${String(minutes).padStart(2, "0")}:${seconds}`;
  return `${String(minutes)}:${seconds}`;
}

/** Replaces `{{name}}` placeholders; numbers go through formatNumber, unknown names stay visible. */
export function interpolate(template: string, vars: SquawkTemplateVars | undefined): string {
  return template.replace(/\{\{(\w+)\}\}/g, (placeholder, name: string) => {
    const value = vars?.[name];
    if (value === undefined) return placeholder;
    return typeof value === "number" ? formatNumber(value) : value;
  });
}

/** Renders a Squawk line: grawlix-masked by default, `uncensoredText` only when the toggle is on. */
export function formatSquawkText(
  line: Pick<SquawkLineDef, "maskedText" | "uncensoredText">,
  vars: SquawkTemplateVars | undefined,
  uncensored: boolean,
): string {
  const template = uncensored && line.uncensoredText ? line.uncensoredText : line.maskedText;
  return interpolate(template, vars);
}

const PERCENT_EFFECT_KINDS: ReadonlySet<string> = new Set<V1UpgradeEffectKind>([
  "token_refill_pct",
  "token_cost_reduction",
  "stream_speed_pct",
  "bug_rate_reduction",
  "review_speed_pct",
  "skim_accuracy",
  "auto_scan_chance",
  "eagle_eye_xp_mult",
  "ci_coverage",
  "postmortem_lessons_mult",
  "flow_fill_pct",
]);

/** Formats one level's effect amount: fractional percentage kinds ×100, counts as plain numbers. */
export function formatEffectAmount(def: Pick<UpgradeDef, "effectKind" | "effectPerLevel">): string {
  if (PERCENT_EFFECT_KINDS.has(def.effectKind)) {
    return String(Math.round(def.effectPerLevel * PERCENT));
  }
  return formatNumber(def.effectPerLevel);
}

/** Fills an upgrade's `{{effect}}` copy from `def.effectPerLevel` (`+20% stream speed`). */
export function formatUpgradeEffectText(
  def: Pick<UpgradeDef, "effectKind" | "effectPerLevel">,
  copy: Pick<UpgradeCopyDef, "effectText">,
): string {
  const isFraction = Math.abs(def.effectPerLevel) < 1 && copy.effectText.includes("{{effect}}%");
  const amount = isFraction
    ? String(Math.round(def.effectPerLevel * PERCENT))
    : formatEffectAmount(def);
  return copy.effectText.replaceAll("{{effect}}", amount);
}

// ───────── Lightweight single-line TypeScript tokenizer (mirrors src/render/ts-tokenizer.ts) ─────────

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

function classifyIdentifier(
  word: string,
  rest: string,
  previous: TsToken | undefined,
): TsTokenKind {
  if (KEYWORDS.has(word)) return "keyword";
  if (CONSTANT_WORDS.has(word) || ALL_CAPS.test(word)) return "number";
  if (TYPE_WORDS.has(word)) return "type";
  const nextChar = rest.trimStart().charAt(0);
  if (nextChar === "(") return "function";
  const afterDot = previous?.kind === "punct" && previous.text.endsWith(".");
  if (afterDot) return "property";
  const opensObject = previous?.kind === "punct" && /[{,]$/.test(previous.text);
  if (opensObject && nextChar === ":") return "property";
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
