import { ok } from "../assert";
import type { Result } from "../assert";
import type {
  HunkDiffStat,
  HunkHandoffMeta,
  HunkHandoffState,
  HunkReviewerTier,
  HunkRiskTag,
} from "../domain-types";
import { ratio, seconds } from "../units";
import type { Seconds } from "../units";
import { corrupt, isFiniteNumber, isPlainObject, readBool, readClampedInt } from "./guard-utils";
import type { SaveParseError } from "./guard-utils";

const RISK_TAGS: readonly HunkRiskTag[] = ["boilerplate", "logic", "risky"];
const HANDOFF_STATES: readonly HunkHandoffState[] = ["unreviewed", "approved", "flagged"];
const REVIEWER_TIERS: readonly HunkReviewerTier[] = [
  "starter",
  "fast",
  "workhorse",
  "heavy",
  "flagship",
];

/** Optional extra fields persisted on an EditorHunk across versions. */
export interface HunkOptionalExtras {
  readonly stallRemainingSec?: Seconds;
  readonly reviewPenaltySec?: Seconds;
  readonly diffStatOverride?: HunkDiffStat;
  readonly autoScannedBugFixed?: boolean;
  readonly reviewedLines?: number;
  readonly reviewPaid?: boolean;
  readonly riskTag?: HunkRiskTag;
  readonly autoFixedByRule?: string;
  readonly handoff?: HunkHandoffMeta;
}

function validateDiffStat(raw: unknown, path: string): Result<HunkDiffStat, SaveParseError> {
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object`);
  const added = readClampedInt(raw, "added", 0, `${path}.added`, 0);
  if (!added.ok) return added;
  const removed = readClampedInt(raw, "removed", 0, `${path}.removed`, 0);
  if (!removed.ok) return removed;
  return ok({ added: added.value, removed: removed.value });
}

function readOptionalSeconds(
  raw: Record<string, unknown>,
  key: string,
  path: string,
): Result<Seconds | undefined, SaveParseError> {
  const value = raw[key];
  if (value === undefined) return ok(undefined);
  if (!isFiniteNumber(value)) return corrupt(`${path}.${key} must be a finite number`);
  return ok(seconds(Math.max(0, value)));
}

function readOptionalReviewedLines(
  raw: Record<string, unknown>,
  lineCount: number,
  path: string,
): Result<number | undefined, SaveParseError> {
  const value = raw["reviewedLines"];
  if (value === undefined) return ok(undefined);
  if (!isFiniteNumber(value) || !Number.isInteger(value) || value < 0 || value > lineCount) {
    return corrupt(`${path}.reviewedLines must be an integer in 0..${String(lineCount)}`);
  }
  return ok(value);
}

function readOptionalBool(
  raw: Record<string, unknown>,
  key: string,
  path: string,
): Result<boolean | undefined, SaveParseError> {
  const value = raw[key];
  if (value === undefined) return ok(undefined);
  if (typeof value !== "boolean") return corrupt(`${path}.${key} must be a boolean`);
  return ok(value);
}

function readOptionalRiskTag(raw: Record<string, unknown>): HunkRiskTag | undefined {
  const value = raw["riskTag"];
  for (const tag of RISK_TAGS) {
    if (value === tag) return tag;
  }
  return undefined;
}

function readOptionalHandoff(raw: Record<string, unknown>): HunkHandoffMeta | undefined {
  const value = raw["handoff"];
  if (!isPlainObject(value)) return undefined;
  const tier = REVIEWER_TIERS.find((candidate) => candidate === value["reviewedByTier"]);
  const handoffState = HANDOFF_STATES.find((candidate) => candidate === value["handoffState"]);
  if (tier === undefined || handoffState === undefined) return undefined;
  const confRaw = value["confidence"];
  const confidence = isFiniteNumber(confRaw)
    ? ratio(Math.max(0, Math.min(1, confRaw)))
    : ratio(0.5);
  const note = typeof value["reviewerNote"] === "string" ? value["reviewerNote"] : undefined;
  return {
    reviewedByTier: tier,
    handoffState,
    confidence,
    ...(note !== undefined ? { reviewerNote: note } : {}),
  };
}

function readV9HunkFields(
  raw: Record<string, unknown>,
): Pick<HunkOptionalExtras, "riskTag" | "autoFixedByRule" | "handoff"> {
  const riskTag = readOptionalRiskTag(raw);
  const autoFixedByRule =
    typeof raw["autoFixedByRule"] === "string" && raw["autoFixedByRule"].length > 0
      ? raw["autoFixedByRule"]
      : undefined;
  const handoff = readOptionalHandoff(raw);
  return {
    ...(riskTag !== undefined ? { riskTag } : {}),
    ...(autoFixedByRule !== undefined ? { autoFixedByRule } : {}),
    ...(handoff !== undefined ? { handoff } : {}),
  };
}

/** Validates optional persisted fields on an EditorHunk (old saves without them hydrate safely). */
export function validateHunkExtras(
  raw: Record<string, unknown>,
  lineCount: number,
  path: string,
): Result<HunkOptionalExtras, SaveParseError> {
  const stall = readOptionalSeconds(raw, "stallRemainingSec", path);
  if (!stall.ok) return stall;
  const penalty = readOptionalSeconds(raw, "reviewPenaltySec", path);
  if (!penalty.ok) return penalty;
  let diffStatOverride: HunkDiffStat | undefined;
  if (raw["diffStatOverride"] !== undefined) {
    const parsed = validateDiffStat(raw["diffStatOverride"], `${path}.diffStatOverride`);
    if (!parsed.ok) return parsed;
    diffStatOverride = parsed.value;
  }
  const autoScannedBugFixed = readBool(
    raw,
    "autoScannedBugFixed",
    false,
    `${path}.autoScannedBugFixed`,
  );
  if (!autoScannedBugFixed.ok) return autoScannedBugFixed;
  const reviewedLines = readOptionalReviewedLines(raw, lineCount, path);
  if (!reviewedLines.ok) return reviewedLines;
  const reviewPaid = readOptionalBool(raw, "reviewPaid", path);
  if (!reviewPaid.ok) return reviewPaid;
  return ok({
    ...(stall.value !== undefined ? { stallRemainingSec: stall.value } : {}),
    ...(penalty.value !== undefined ? { reviewPenaltySec: penalty.value } : {}),
    ...(diffStatOverride !== undefined ? { diffStatOverride } : {}),
    ...(autoScannedBugFixed.value ? { autoScannedBugFixed: true } : {}),
    ...(reviewedLines.value !== undefined ? { reviewedLines: reviewedLines.value } : {}),
    ...(reviewPaid.value !== undefined ? { reviewPaid: reviewPaid.value } : {}),
    ...readV9HunkFields(raw),
  });
}
