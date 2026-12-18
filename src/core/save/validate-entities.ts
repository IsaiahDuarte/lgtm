import { ok } from "../assert";
import type { Result } from "../assert";
import type {
  ActivePrBlock,
  ActivePrBlockState,
  BugSeverity,
  BugType,
  CodeLine,
  CodeLineKind,
  EditorHunk,
  HunkBug,
  HunkDiffStat,
  HunkStatus,
  QueuedReviewItem,
} from "../domain-types";
import { ratio, seconds } from "../units";
import type { Seconds } from "../units";
import {
  corrupt,
  isFiniteNumber,
  isPlainObject,
  pickLiteral,
  readBool,
  readClampedInt,
  readFinite,
  readNonNeg,
  readNullableStr,
  readStr,
  requireStr,
  validateArray,
} from "./guard-utils";
import type { SaveParseError } from "./guard-utils";

/** Canonical list of BugType literals for runtime save validation. */
export const BUG_TYPE_VALUES = [
  "hallucinated_import",
  "off_by_one",
  "null_check",
  "missing_await",
  "type_escape",
  "deleted_tests",
  "hardcoded_secret",
  "stub",
  "n_plus_one",
  "agent_wandered",
] as const satisfies readonly BugType[];

/** Canonical list of BugSeverity literals for runtime save validation. */
export const BUG_SEVERITY_VALUES = [
  "minor",
  "major",
  "critical",
] as const satisfies readonly BugSeverity[];

const CODE_LINE_KIND_VALUES = [
  "add",
  "remove",
  "context",
] as const satisfies readonly CodeLineKind[];
const HUNK_STATUS_VALUES = [
  "streaming",
  "pending",
  "reviewing",
  "accepted",
  "fixed",
] as const satisfies readonly HunkStatus[];

/** Validates a single CodeLine inside an editor hunk or queued review item. */
export function validateCodeLine(raw: unknown, path: string): Result<CodeLine, SaveParseError> {
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object`);
  const lineNumber = readClampedInt(raw, "lineNumber", 1, `${path}.lineNumber`, 0);
  if (!lineNumber.ok) return lineNumber;
  const kind = pickLiteral(raw["kind"], CODE_LINE_KIND_VALUES, `${path}.kind`);
  if (!kind.ok) return kind;
  const text = requireStr(raw, "text", `${path}.text`);
  if (!text.ok) return text;
  const fixedTextRaw = raw["fixedText"];
  if (fixedTextRaw !== undefined && typeof fixedTextRaw !== "string") {
    return corrupt(`${path}.fixedText must be a string`);
  }
  const fixedKindRaw = raw["fixedKind"];
  let fixedKind: CodeLineKind | undefined;
  if (fixedKindRaw !== undefined) {
    const parsedKind = pickLiteral(fixedKindRaw, CODE_LINE_KIND_VALUES, `${path}.fixedKind`);
    if (!parsedKind.ok) return parsedKind;
    fixedKind = parsedKind.value;
  }
  return ok({
    lineNumber: lineNumber.value,
    kind: kind.value,
    text: text.value,
    ...(fixedTextRaw !== undefined ? { fixedText: fixedTextRaw } : {}),
    ...(fixedKind !== undefined ? { fixedKind } : {}),
  });
}

/** Validates a HunkBug attached to a hunk or pull request. */
export function validateHunkBug(raw: unknown, path: string): Result<HunkBug, SaveParseError> {
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object`);
  const id = requireStr(raw, "id", `${path}.id`);
  if (!id.ok) return id;
  const bugType = pickLiteral(raw["bugType"], BUG_TYPE_VALUES, `${path}.bugType`);
  if (!bugType.ok) return bugType;
  const severity = pickLiteral(raw["severity"], BUG_SEVERITY_VALUES, `${path}.severity`);
  if (!severity.ok) return severity;
  const lineIndex = readClampedInt(raw, "lineIndex", 0, `${path}.lineIndex`, 0);
  if (!lineIndex.ok) return lineIndex;
  const tell = requireStr(raw, "tell", `${path}.tell`);
  if (!tell.ok) return tell;
  return ok({
    id: id.value,
    bugType: bugType.value,
    severity: severity.value,
    lineIndex: lineIndex.value,
    tell: tell.value,
  });
}

function validateNullableBug(raw: unknown, path: string): Result<HunkBug | null, SaveParseError> {
  if (raw === null || raw === undefined) return ok(null);
  return validateHunkBug(raw, path);
}

function validateDiffStat(raw: unknown, path: string): Result<HunkDiffStat, SaveParseError> {
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object`);
  const added = readClampedInt(raw, "added", 0, `${path}.added`, 0);
  if (!added.ok) return added;
  const removed = readClampedInt(raw, "removed", 0, `${path}.removed`, 0);
  if (!removed.ok) return removed;
  return ok({ added: added.value, removed: removed.value });
}

interface HunkOptionalExtras {
  readonly stallRemainingSec?: Seconds;
  readonly reviewPenaltySec?: Seconds;
  readonly diffStatOverride?: HunkDiffStat;
  readonly autoScannedBugFixed?: boolean;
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

function validateHunkExtras(
  raw: Record<string, unknown>,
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
  return ok({
    ...(stall.value !== undefined ? { stallRemainingSec: stall.value } : {}),
    ...(penalty.value !== undefined ? { reviewPenaltySec: penalty.value } : {}),
    ...(diffStatOverride !== undefined ? { diffStatOverride } : {}),
    ...(autoScannedBugFixed.value ? { autoScannedBugFixed: true } : {}),
  });
}

type HunkIdentity = Pick<EditorHunk, "id" | "laneIndex" | "ticketId" | "templateId" | "filePath">;

function validateHunkIdentity(
  raw: Record<string, unknown>,
  path: string,
): Result<HunkIdentity, SaveParseError> {
  const id = requireStr(raw, "id", `${path}.id`);
  if (!id.ok) return id;
  const laneIndex = readClampedInt(raw, "laneIndex", 0, `${path}.laneIndex`, 0);
  if (!laneIndex.ok) return laneIndex;
  const ticketId = requireStr(raw, "ticketId", `${path}.ticketId`);
  if (!ticketId.ok) return ticketId;
  const templateId = requireStr(raw, "templateId", `${path}.templateId`);
  if (!templateId.ok) return templateId;
  const filePath = readStr(raw, "filePath", "", `${path}.filePath`);
  if (!filePath.ok) return filePath;
  return ok({
    id: id.value,
    laneIndex: laneIndex.value,
    ticketId: ticketId.value,
    templateId: templateId.value,
    filePath: filePath.value,
  });
}

/** Validates an EditorHunk entry in the editor state. */
export function validateEditorHunk(raw: unknown, path: string): Result<EditorHunk, SaveParseError> {
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object`);
  const identity = validateHunkIdentity(raw, path);
  if (!identity.ok) return identity;
  const lines = validateArray(raw["lines"], `${path}.lines`, validateCodeLine);
  if (!lines.ok) return lines;
  const status = pickLiteral(raw["status"], HUNK_STATUS_VALUES, `${path}.status`);
  if (!status.ok) return status;
  const streamProgress = readFinite(raw, "streamProgress", 1, `${path}.streamProgress`);
  if (!streamProgress.ok) return streamProgress;
  const bug = validateNullableBug(raw["bug"], `${path}.bug`);
  if (!bug.ok) return bug;
  const reviewedByPlayer = readBool(raw, "reviewedByPlayer", false, `${path}.reviewedByPlayer`);
  if (!reviewedByPlayer.ok) return reviewedByPlayer;
  const createdAtSec = readNonNeg(raw, "createdAtSec", 0, `${path}.createdAtSec`);
  if (!createdAtSec.ok) return createdAtSec;
  const extras = validateHunkExtras(raw, path);
  if (!extras.ok) return extras;
  return ok({
    ...identity.value,
    lines: lines.value,
    status: status.value,
    streamProgress: ratio(streamProgress.value),
    bug: bug.value,
    reviewedByPlayer: reviewedByPlayer.value,
    createdAtSec: seconds(createdAtSec.value),
    ...extras.value,
  });
}

const ACTIVE_PR_BLOCK_STATES = [
  "pending",
  "accepted_unreviewed",
  "reviewed_clean",
  "bug_caught",
] as const satisfies readonly ActivePrBlockState[];

/** Validates a persisted ActivePrBlock on EditorState.pendingPrBlocks. */
export function validateActivePrBlock(
  raw: unknown,
  path: string,
): Result<ActivePrBlock, SaveParseError> {
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object`);
  const hunkId = requireStr(raw, "hunkId", `${path}.hunkId`);
  if (!hunkId.ok) return hunkId;
  const state = pickLiteral(raw["state"], ACTIVE_PR_BLOCK_STATES, `${path}.state`);
  if (!state.ok) return state;
  return ok({ hunkId: hunkId.value, state: state.value });
}

/** Validates a QueuedReviewItem in the rate-limit review queue. */
export function validateQueuedReviewItem(
  raw: unknown,
  path: string,
): Result<QueuedReviewItem, SaveParseError> {
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object`);
  const id = requireStr(raw, "id", `${path}.id`);
  if (!id.ok) return id;
  const hunkId = requireStr(raw, "hunkId", `${path}.hunkId`);
  if (!hunkId.ok) return hunkId;
  const commitHash = requireStr(raw, "commitHash", `${path}.commitHash`);
  if (!commitHash.ok) return commitHash;
  const prId = readNullableStr(raw, "prId", null, `${path}.prId`);
  if (!prId.ok) return prId;
  const ticketId = requireStr(raw, "ticketId", `${path}.ticketId`);
  if (!ticketId.ok) return ticketId;
  const lines = validateArray(raw["lines"], `${path}.lines`, validateCodeLine);
  if (!lines.ok) return lines;
  const bug = validateNullableBug(raw["bug"], `${path}.bug`);
  if (!bug.ok) return bug;
  const queuedAtSec = readNonNeg(raw, "queuedAtSec", 0, `${path}.queuedAtSec`);
  if (!queuedAtSec.ok) return queuedAtSec;
  return ok({
    id: id.value,
    hunkId: hunkId.value,
    commitHash: commitHash.value,
    prId: prId.value,
    ticketId: ticketId.value,
    lines: lines.value,
    bug: bug.value,
    queuedAtSec: seconds(queuedAtSec.value),
  });
}
