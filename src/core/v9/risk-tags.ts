import type { HunkTag, TicketDef } from "../content/schemas";
import type { CodeLine, EditorHunk, HunkRiskTag } from "../domain-types";
import type { TicketRiskClass } from "../state-v9";

const RISKY_PATH_PATTERN =
  /auth|secret|token|billing|payout|payment|role|perm|audit|schema|migrat|security|session|sql|db|prod|middleware|payroll/i;

const BOILERPLATE_PATH_PATTERN =
  /button|badge|spinner|theme|style|css|copy|typo|banner|icon|config|env|README|spec|test/i;

const MIGRATION_TICKET_PATTERN = /migrat|schema|rewrite|sso|audit|upgrade|database|refactor/i;

const RISKY_TICKET_PATTERN =
  /security|permission|role|secret|billing|payout|sev|prod|compliance|launch|the-pr|bulk-approve|delete/i;

const BOILERPLATE_TICKET_PATTERN =
  /typo|button|blue|spinner|badge|dark-mode|deps|flaky|copy|css|polish|label|tooltip|icon/i;

const TRIVIAL_LINE_PATTERN =
  /^(?:\/\/.*|\/\*.*\*\/|[{}()[\];,]+|return\s*\(?|<\/[A-Za-z0-9_-]+>|export\s+type\s+.*|import\s+type\s+.*)$/;

const LOGIC_CODE_PATTERN =
  /\b(?:if|else|for|while|switch|await|async|throw|catch|try|query|select|delete|update|insert|auth|token|secret|permission|role|slice|filter|reduce)\b/i;

const MAX_COLLAPSED_BOILERPLATE_STEPS = 2;
const MAX_COLLAPSED_LOGIC_STEPS = 3;
const MAX_COLLAPSED_RISKY_STEPS = 4;

interface TicketWithOptionalRisk extends TicketDef {
  readonly riskClass?: TicketRiskClass;
}

/** Deterministically classifies a ticket into one of the 4 Era 3 routing risk classes. */
export function classifyTicketRisk(ticket: TicketDef): TicketRiskClass {
  const withRisk: TicketWithOptionalRisk = ticket;
  if (withRisk.riskClass !== undefined) return withRisk.riskClass;

  const text = `${ticket.id} ${ticket.title} ${ticket.commitSubject}`;
  if (MIGRATION_TICKET_PATTERN.test(text)) return "migration";
  if (ticket.isBugTicket === true || RISKY_TICKET_PATTERN.test(text)) return "risky";
  if (ticket.tags.includes("schema") && ticket.tags.includes("api")) return "risky";

  const hasOnlyLightTags = ticket.tags.every(
    (tag) => tag === "ui" || tag === "config" || tag === "test",
  );
  if (
    ticket.commitPrefix === "chore" ||
    BOILERPLATE_TICKET_PATTERN.test(text) ||
    (ticket.isFiller && hasOnlyLightTags)
  ) {
    return "boilerplate";
  }
  return "feature";
}

function hasRiskyCodeSignal(lines: readonly CodeLine[]): boolean {
  for (const line of lines) {
    if (line.kind === "context") continue;
    if (
      /secret|api_?key|token|password|drop\s+table|delete\s+from|bypass|eval\(|as\s+any/i.test(
        line.text,
      )
    ) {
      return true;
    }
  }
  return false;
}

function hasSubstantiveLogicLine(lines: readonly CodeLine[]): boolean {
  let logicCount = 0;
  for (const line of lines) {
    if (line.kind === "context") continue;
    if (LOGIC_CODE_PATTERN.test(line.text)) logicCount += 1;
  }
  return logicCount >= 2;
}

/**
 * Deterministically classifies a rendered EditorHunk into `boilerplate | logic | risky`.
 * Never inspects `hunk.bug`, so UI risk badges never leak hidden bugs.
 */
export function classifyHunkRisk(
  ticket: TicketDef,
  filePath: string,
  templateTags: readonly HunkTag[],
  lines: readonly CodeLine[],
): HunkRiskTag {
  const ticketRisk = classifyTicketRisk(ticket);
  if (
    RISKY_PATH_PATTERN.test(filePath) ||
    templateTags.includes("schema") ||
    hasRiskyCodeSignal(lines)
  ) {
    return "risky";
  }
  if (ticketRisk === "risky" || ticketRisk === "migration") {
    return templateTags.includes("api") ? "risky" : "logic";
  }
  const isLightTemplate = templateTags.every(
    (tag) => tag === "ui" || tag === "config" || tag === "test",
  );
  if (
    ticketRisk === "boilerplate" ||
    (BOILERPLATE_PATH_PATTERN.test(filePath) && !hasSubstantiveLogicLine(lines)) ||
    (isLightTemplate && !hasSubstantiveLogicLine(lines))
  ) {
    return "boilerplate";
  }
  return "logic";
}

/** Returns true when a diff line is unchanged context or pure syntactic boilerplate. */
export function isTrivialBoilerplateLine(line: CodeLine): boolean {
  if (line.kind === "context") return true;
  const trimmed = line.text.trim();
  if (trimmed.length === 0) return true;
  return TRIVIAL_LINE_PATTERN.test(trimmed);
}

function maxCollapsedLinesForTag(riskTag: HunkRiskTag): number {
  if (riskTag === "boilerplate") return MAX_COLLAPSED_BOILERPLATE_STEPS;
  if (riskTag === "risky") return MAX_COLLAPSED_RISKY_STEPS;
  return MAX_COLLAPSED_LOGIC_STEPS;
}

function evenlySpacedSubset(indices: readonly number[], maxCount: number): readonly number[] {
  if (indices.length <= maxCount) return indices;
  if (maxCount <= 1) {
    const first = indices[0];
    return first !== undefined ? [first] : [];
  }
  const out: number[] = [];
  const lastIdx = indices.length - 1;
  for (let slot = 0; slot < maxCount; slot += 1) {
    const pick = Math.round((slot * lastIdx) / (maxCount - 1));
    const value = indices[pick];
    if (value !== undefined && !out.includes(value)) out.push(value);
  }
  return out;
}

/**
 * Computes the ordered line indices to inspect when unchanged & boilerplate lines are collapsed.
 * Caps visible review steps by risk tier so `bigger_hunks` / `context_boost` never adds tedium.
 */
export function computeReviewableLineIndices(
  lines: readonly CodeLine[],
  riskTag: HunkRiskTag = "logic",
): readonly number[] {
  if (lines.length === 0) return [];
  const substantive: number[] = [];
  const changed: number[] = [];
  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    if (line === undefined) continue;
    if (line.kind !== "context") changed.push(idx);
    if (!isTrivialBoilerplateLine(line)) substantive.push(idx);
  }
  const candidates = substantive.length > 0 ? substantive : changed;
  if (candidates.length === 0) return [0];
  return evenlySpacedSubset(candidates, maxCollapsedLinesForTag(riskTag));
}

/** Result of advancing a collapsed review cursor across risky/changed lines in a hunk. */
export interface CollapsedReviewStep {
  readonly nextLines: number;
  readonly reviewedCount: number;
  readonly totalReviewable: number;
  readonly isComplete: boolean;
}

/**
 * Advances `ReviewStepLine` across only the reviewable (changed/risky) lines of a tagged hunk.
 * Any bug situated between `prevLines` and `nextLines` is still caught in the stepped range.
 */
export function advanceCollapsedReviewCursor(
  hunk: EditorHunk,
  prevLines: number,
  stepSize: number,
): CollapsedReviewStep {
  const reviewable = computeReviewableLineIndices(hunk.lines, hunk.riskTag ?? "logic");
  const totalReviewable = reviewable.length;
  const remaining = reviewable.filter((idx) => idx >= prevLines);
  if (remaining.length <= stepSize) {
    return {
      nextLines: hunk.lines.length,
      reviewedCount: totalReviewable,
      totalReviewable,
      isComplete: true,
    };
  }
  const targetIdx = remaining[stepSize - 1];
  const nextLines = targetIdx !== undefined ? targetIdx + 1 : hunk.lines.length;
  const reviewedCount = reviewable.filter((idx) => idx < nextLines).length;
  return {
    nextLines,
    reviewedCount,
    totalReviewable,
    isComplete: nextLines >= hunk.lines.length || reviewedCount >= totalReviewable,
  };
}

/** Returns the effective hunk risk tag, falling back to `"logic"` for legacy untagged hunks. */
export function getHunkRiskTag(hunk: EditorHunk): HunkRiskTag {
  return hunk.riskTag ?? "logic";
}
