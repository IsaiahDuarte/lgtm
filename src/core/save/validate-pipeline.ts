import { ok } from "../assert";
import type { Result } from "../assert";
import type {
  BugCatcher,
  GitCommit,
  LatentBug,
  PipelineStage,
  PrBounceInfo,
  PrReviewer,
  PullRequest,
  PullRequestStatus,
  RolledBackTicket,
} from "../domain-types";
import { seconds } from "../units";
import {
  corrupt,
  isPlainObject,
  pickLiteral,
  readBool,
  readClampedInt,
  readNonNeg,
  readStrArray,
  requireStr,
  validateArray,
} from "./guard-utils";
import type { SaveParseError } from "./guard-utils";
import { BUG_SEVERITY_VALUES, BUG_TYPE_VALUES, validateHunkBug } from "./validate-entities";

const PIPELINE_STAGE_VALUES = [
  "ci",
  "review",
  "merge",
  "deploy",
] as const satisfies readonly PipelineStage[];
const PR_STATUS_VALUES = [
  "active",
  "waiting_manual",
  "bounced",
] as const satisfies readonly PullRequestStatus[];
const PR_REVIEWER_VALUES = ["priya", "bot", "none"] as const satisfies readonly PrReviewer[];
const BUG_CATCHER_VALUES = ["ci", "priya", "bot"] as const satisfies readonly BugCatcher[];

function validatePrBounce(raw: unknown, path: string): Result<PrBounceInfo | null, SaveParseError> {
  if (raw === null || raw === undefined) return ok(null);
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object or null`);
  const rawBugType = raw["bugType"];
  const bugType =
    rawBugType === null ? ok(null) : pickLiteral(rawBugType, BUG_TYPE_VALUES, `${path}.bugType`);
  if (!bugType.ok) return bugType;
  const caughtBy = pickLiteral(raw["caughtBy"], BUG_CATCHER_VALUES, `${path}.caughtBy`);
  if (!caughtBy.ok) return caughtBy;
  const isFlaky = readBool(raw, "isFlaky", false, `${path}.isFlaky`);
  if (!isFlaky.ok) return isFlaky;
  return ok({ bugType: bugType.value, caughtBy: caughtBy.value, isFlaky: isFlaky.value });
}

interface PrNumericFields {
  readonly stageRemainingSec: number;
  readonly stageDurationSec: number;
  readonly ciChecksPassed: number;
  readonly ciChecksTotal: number;
}

function validatePrNumbers(
  raw: Record<string, unknown>,
  path: string,
): Result<PrNumericFields, SaveParseError> {
  const stageRemainingSec = readNonNeg(raw, "stageRemainingSec", 0, `${path}.stageRemainingSec`);
  if (!stageRemainingSec.ok) return stageRemainingSec;
  const stageDurationSec = readNonNeg(raw, "stageDurationSec", 0, `${path}.stageDurationSec`);
  if (!stageDurationSec.ok) return stageDurationSec;
  const ciChecksTotal = readClampedInt(raw, "ciChecksTotal", 0, `${path}.ciChecksTotal`, 0);
  if (!ciChecksTotal.ok) return ciChecksTotal;
  const ciChecksPassed = readClampedInt(raw, "ciChecksPassed", 0, `${path}.ciChecksPassed`, 0);
  if (!ciChecksPassed.ok) return ciChecksPassed;
  return ok({
    stageRemainingSec: stageRemainingSec.value,
    stageDurationSec: stageDurationSec.value,
    ciChecksTotal: ciChecksTotal.value,
    ciChecksPassed: Math.min(ciChecksPassed.value, ciChecksTotal.value),
  });
}

interface PrReviewSlice {
  readonly bugs: PullRequest["bugs"];
  readonly reviewer: PrReviewer;
  readonly bounce: PrBounceInfo | null;
}

function validatePrReviewSlice(
  raw: Record<string, unknown>,
  path: string,
): Result<PrReviewSlice, SaveParseError> {
  const bugs = validateArray(
    raw["bugs"] === undefined ? [] : raw["bugs"],
    `${path}.bugs`,
    validateHunkBug,
  );
  if (!bugs.ok) return bugs;
  const reviewer = pickLiteral(
    raw["reviewer"] === undefined ? "none" : raw["reviewer"],
    PR_REVIEWER_VALUES,
    `${path}.reviewer`,
  );
  if (!reviewer.ok) return reviewer;
  const bounce = validatePrBounce(raw["bounce"], `${path}.bounce`);
  if (!bounce.ok) return bounce;
  return ok({ bugs: bugs.value, reviewer: reviewer.value, bounce: bounce.value });
}

/** Validates a PullRequest card on the delivery pipeline conveyor. */
export function validatePullRequest(
  raw: unknown,
  path: string,
): Result<PullRequest, SaveParseError> {
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object`);
  const id = requireStr(raw, "id", `${path}.id`);
  if (!id.ok) return id;
  const ticketId = requireStr(raw, "ticketId", `${path}.ticketId`);
  if (!ticketId.ok) return ticketId;
  const commitHashes = readStrArray(raw, "commitHashes", [], `${path}.commitHashes`);
  if (!commitHashes.ok) return commitHashes;
  const stage = pickLiteral(raw["stage"], PIPELINE_STAGE_VALUES, `${path}.stage`);
  if (!stage.ok) return stage;
  const status = pickLiteral(raw["status"], PR_STATUS_VALUES, `${path}.status`);
  if (!status.ok) return status;
  const nums = validatePrNumbers(raw, path);
  if (!nums.ok) return nums;
  const review = validatePrReviewSlice(raw, path);
  if (!review.ok) return review;
  return ok({
    id: id.value,
    ticketId: ticketId.value,
    commitHashes: commitHashes.value,
    stage: stage.value,
    stageRemainingSec: seconds(nums.value.stageRemainingSec),
    stageDurationSec: seconds(nums.value.stageDurationSec),
    status: status.value,
    ciChecksPassed: nums.value.ciChecksPassed,
    ciChecksTotal: nums.value.ciChecksTotal,
    ...review.value,
  });
}

/** Validates a GitCommit entry in local git history. */
export function validateGitCommit(raw: unknown, path: string): Result<GitCommit, SaveParseError> {
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object`);
  const hash = requireStr(raw, "hash", `${path}.hash`);
  if (!hash.ok) return hash;
  const message = requireStr(raw, "message", `${path}.message`);
  if (!message.ok) return message;
  const ticketId = requireStr(raw, "ticketId", `${path}.ticketId`);
  if (!ticketId.ok) return ticketId;
  const createdAtSec = readNonNeg(raw, "createdAtSec", 0, `${path}.createdAtSec`);
  if (!createdAtSec.ok) return createdAtSec;
  const reviewed = readBool(raw, "reviewed", false, `${path}.reviewed`);
  if (!reviewed.ok) return reviewed;
  return ok({
    hash: hash.value,
    message: message.value,
    ticketId: ticketId.value,
    createdAtSec: seconds(createdAtSec.value),
    reviewed: reviewed.value,
  });
}

/** Validates a LatentBug in production state. */
export function validateLatentBug(raw: unknown, path: string): Result<LatentBug, SaveParseError> {
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object`);
  const id = requireStr(raw, "id", `${path}.id`);
  if (!id.ok) return id;
  const bugType = pickLiteral(raw["bugType"], BUG_TYPE_VALUES, `${path}.bugType`);
  if (!bugType.ok) return bugType;
  const severity = pickLiteral(raw["severity"], BUG_SEVERITY_VALUES, `${path}.severity`);
  if (!severity.ok) return severity;
  const ticketId = requireStr(raw, "ticketId", `${path}.ticketId`);
  if (!ticketId.ok) return ticketId;
  const introducedAtSec = readNonNeg(raw, "introducedAtSec", 0, `${path}.introducedAtSec`);
  if (!introducedAtSec.ok) return introducedAtSec;
  return ok({
    id: id.value,
    bugType: bugType.value,
    severity: severity.value,
    ticketId: ticketId.value,
    introducedAtSec: seconds(introducedAtSec.value),
  });
}

/** Validates a RolledBackTicket window in production state. */
export function validateRolledBackTicket(
  raw: unknown,
  path: string,
): Result<RolledBackTicket, SaveParseError> {
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object`);
  const ticketId = requireStr(raw, "ticketId", `${path}.ticketId`);
  if (!ticketId.ok) return ticketId;
  const untilSec = readNonNeg(raw, "untilSec", 0, `${path}.untilSec`);
  if (!untilSec.ok) return untilSec;
  return ok({ ticketId: ticketId.value, untilSec: seconds(untilSec.value) });
}
