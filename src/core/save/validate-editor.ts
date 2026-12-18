import { ok } from "../assert";
import type { Result } from "../assert";
import type { HunkDiffStat } from "../domain-types";
import { seconds } from "../units";
import type { Seconds } from "../units";
import { corrupt, isFiniteNumber, isPlainObject, readBool, readClampedInt } from "./guard-utils";
import type { SaveParseError } from "./guard-utils";

/** Optional extra fields persisted on an EditorHunk across versions. */
export interface HunkOptionalExtras {
  readonly stallRemainingSec?: Seconds;
  readonly reviewPenaltySec?: Seconds;
  readonly diffStatOverride?: HunkDiffStat;
  readonly autoScannedBugFixed?: boolean;
  readonly reviewedLines?: number;
  readonly reviewPaid?: boolean;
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
  });
}
