import { ok } from "../assert";
import type { Result } from "../assert";
import { ACT23_TUNING } from "../content/act23/tuning-act23";
import type { MergeConflictSide, MergeConflictState } from "../domain-types";
import { seconds } from "../units";
import {
  corrupt,
  isPlainObject,
  pickLiteral,
  readClampedInt,
  readNonNeg,
  readStrArray,
  requireStr,
} from "./guard-utils";
import type { SaveParseError } from "./guard-utils";

const MERGE_CONFLICT_SIDES: readonly MergeConflictSide[] = ["ours", "theirs"];

type ConflictTiming = Pick<MergeConflictState, "createdAtSec" | "remainingSec" | "durationSec">;

function validateConflictTiming(
  raw: Record<string, unknown>,
  path: string,
): Result<ConflictTiming, SaveParseError> {
  const defDur = ACT23_TUNING.quirks.conflictDurationSec;
  const created = readNonNeg(raw, "createdAtSec", 0, `${path}.createdAtSec`);
  if (!created.ok) return created;
  const duration = readNonNeg(raw, "durationSec", defDur, `${path}.durationSec`);
  if (!duration.ok) return duration;
  const remaining = readNonNeg(raw, "remainingSec", defDur, `${path}.remainingSec`);
  if (!remaining.ok) return remaining;
  const dur = Math.max(1, duration.value);
  return ok({
    createdAtSec: seconds(created.value),
    remainingSec: seconds(Math.min(dur, remaining.value)),
    durationSec: seconds(dur),
  });
}

type ConflictContextSlice = Pick<MergeConflictState, "hint" | "contextBefore" | "contextAfter">;

function validateConflictContext(
  raw: Record<string, unknown>,
  path: string,
): Result<ConflictContextSlice, SaveParseError> {
  const hintRaw = raw["hint"];
  if (hintRaw !== undefined && typeof hintRaw !== "string") {
    return corrupt(`${path}.hint must be a string`);
  }
  const before =
    raw["contextBefore"] === undefined
      ? ok(undefined)
      : readStrArray(raw, "contextBefore", [], `${path}.contextBefore`);
  if (!before.ok) return before;
  const after =
    raw["contextAfter"] === undefined
      ? ok(undefined)
      : readStrArray(raw, "contextAfter", [], `${path}.contextAfter`);
  if (!after.ok) return after;
  return ok({
    ...(hintRaw !== undefined ? { hint: hintRaw } : {}),
    ...(before.value !== undefined ? { contextBefore: before.value } : {}),
    ...(after.value !== undefined ? { contextAfter: after.value } : {}),
  });
}

/** Validates an interactive MergeConflictState or null. */
export function validateMergeConflict(
  raw: unknown,
  path: string,
): Result<MergeConflictState | null, SaveParseError> {
  if (raw === null || raw === undefined) return ok(null);
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object or null`);
  const id = requireStr(raw, "id", `${path}.id`);
  const laneA = readClampedInt(raw, "laneA", 0, `${path}.laneA`, 0);
  const laneB = readClampedInt(raw, "laneB", 1, `${path}.laneB`, 0);
  const filePath = requireStr(raw, "filePath", `${path}.filePath`);
  const ours = requireStr(raw, "oursSnippet", `${path}.oursSnippet`);
  const theirs = requireStr(raw, "theirsSnippet", `${path}.theirsSnippet`);
  const side = pickLiteral(raw["correctSide"], MERGE_CONFLICT_SIDES, `${path}.correctSide`);
  const context = validateConflictContext(raw, path);
  const timing = validateConflictTiming(raw, path);
  if (!id.ok) return id;
  if (!laneA.ok) return laneA;
  if (!laneB.ok) return laneB;
  if (!filePath.ok) return filePath;
  if (!ours.ok) return ours;
  if (!theirs.ok) return theirs;
  if (!side.ok) return side;
  if (!context.ok) return context;
  if (!timing.ok) return timing;
  return ok({
    id: id.value,
    laneA: laneA.value,
    laneB: laneB.value,
    filePath: filePath.value,
    oursSnippet: ours.value,
    theirsSnippet: theirs.value,
    correctSide: side.value,
    ...context.value,
    ...timing.value,
  });
}
