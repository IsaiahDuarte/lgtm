import { ok } from "../assert";
import type { Result } from "../assert";
import type {
  ActiveChallengeState,
  ActiveEvent,
  ChallengeKind,
  GoldenPromptState,
  IncidentLogKind,
  IncidentLogLine,
  IncidentState,
  JobHopOfferState,
  PendingEventWarning,
} from "../domain-types";
import { dollars, seconds, xp } from "../units";
import {
  corrupt,
  isPlainObject,
  pickActNumber,
  pickLiteral,
  readBool,
  readClampedInt,
  readNonNeg,
  readStr,
  readStrArray,
  requireStr,
  validateArray,
} from "./guard-utils";
import type { SaveParseError } from "./guard-utils";
import { BUG_SEVERITY_VALUES, BUG_TYPE_VALUES } from "./validate-entities";

const INCIDENT_PHASES = ["triage", "choose_resolution"] as const;
const INCIDENT_LOG_KINDS = [
  "error",
  "warn",
  "info",
  "stack",
] as const satisfies readonly IncidentLogKind[];
const GOLDEN_PROMPT_PHASES = ["drifting", "active"] as const;
const EVENT_WARNING_KINDS = ["incident", "golden_prompt"] as const;
const CHALLENGE_KINDS = [
  "eod_demo",
  "review_sprint",
  "skip_tests",
  "clean_ship",
  "prompt_sprint",
] as const satisfies readonly ChallengeKind[];

function validateIncidentLogLine(
  raw: unknown,
  path: string,
): Result<IncidentLogLine, SaveParseError> {
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object`);
  const index = readClampedInt(raw, "index", 0, `${path}.index`, 0);
  if (!index.ok) return index;
  const text = requireStr(raw, "text", `${path}.text`);
  if (!text.ok) return text;
  const isRootCause = readBool(raw, "isRootCause", false, `${path}.isRootCause`);
  if (!isRootCause.ok) return isRootCause;
  const tapped = readBool(raw, "tapped", false, `${path}.tapped`);
  if (!tapped.ok) return tapped;
  const kind =
    raw["kind"] === undefined
      ? ok(undefined)
      : pickLiteral(raw["kind"], INCIDENT_LOG_KINDS, `${path}.kind`);
  if (!kind.ok) return kind;
  const summaryRaw = raw["summary"];
  if (summaryRaw !== undefined && typeof summaryRaw !== "string") {
    return corrupt(`${path}.summary must be a string`);
  }
  return ok({
    index: index.value,
    text: text.value,
    ...(kind.value !== undefined ? { kind: kind.value } : {}),
    ...(summaryRaw !== undefined ? { summary: summaryRaw } : {}),
    isRootCause: isRootCause.value,
    tapped: tapped.value,
  });
}

type IncidentHeader = Pick<
  IncidentState,
  "id" | "bugId" | "ticketId" | "bugType" | "severity" | "errorCode"
>;

function validateIncidentHeader(
  raw: Record<string, unknown>,
  path: string,
): Result<IncidentHeader, SaveParseError> {
  const id = requireStr(raw, "id", `${path}.id`);
  if (!id.ok) return id;
  const bugId = requireStr(raw, "bugId", `${path}.bugId`);
  if (!bugId.ok) return bugId;
  const ticketId = readStr(raw, "ticketId", "", `${path}.ticketId`);
  if (!ticketId.ok) return ticketId;
  const bugType = pickLiteral(raw["bugType"], BUG_TYPE_VALUES, `${path}.bugType`);
  if (!bugType.ok) return bugType;
  const severity = pickLiteral(raw["severity"], BUG_SEVERITY_VALUES, `${path}.severity`);
  if (!severity.ok) return severity;
  const errorCode = requireStr(raw, "errorCode", `${path}.errorCode`);
  if (!errorCode.ok) return errorCode;
  return ok({
    id: id.value,
    bugId: bugId.value,
    ticketId: ticketId.value,
    bugType: bugType.value,
    severity: severity.value,
    errorCode: errorCode.value,
  });
}

function validateIncidentState(
  raw: Record<string, unknown>,
  path: string,
): Result<IncidentState, SaveParseError> {
  const header = validateIncidentHeader(raw, path);
  if (!header.ok) return header;
  const startedAtSec = readNonNeg(raw, "startedAtSec", 0, `${path}.startedAtSec`);
  if (!startedAtSec.ok) return startedAtSec;
  const elapsedSec = readNonNeg(raw, "elapsedSec", 0, `${path}.elapsedSec`);
  if (!elapsedSec.ok) return elapsedSec;
  const logLines = validateArray(raw["logLines"], `${path}.logLines`, validateIncidentLogLine);
  if (!logLines.ok) return logLines;
  const requiredMatches = readClampedInt(raw, "requiredMatches", 1, `${path}.requiredMatches`, 1);
  if (!requiredMatches.ok) return requiredMatches;
  const matchedCount = readClampedInt(raw, "matchedCount", 0, `${path}.matchedCount`, 0);
  if (!matchedCount.ok) return matchedCount;
  const phase = pickLiteral(raw["phase"], INCIDENT_PHASES, `${path}.phase`);
  if (!phase.ok) return phase;
  return ok({
    kind: "incident",
    ...header.value,
    startedAtSec: seconds(startedAtSec.value),
    elapsedSec: seconds(elapsedSec.value),
    logLines: logLines.value,
    matchedCount: Math.min(matchedCount.value, requiredMatches.value),
    requiredMatches: requiredMatches.value,
    phase: phase.value,
  });
}

function validateGoldenPromptState(
  raw: Record<string, unknown>,
  path: string,
): Result<GoldenPromptState, SaveParseError> {
  const id = requireStr(raw, "id", `${path}.id`);
  if (!id.ok) return id;
  const phase = pickLiteral(raw["phase"], GOLDEN_PROMPT_PHASES, `${path}.phase`);
  if (!phase.ok) return phase;
  const remainingSec = readNonNeg(raw, "remainingSec", 0, `${path}.remainingSec`);
  if (!remainingSec.ok) return remainingSec;
  const durationSec = readNonNeg(raw, "durationSec", 0, `${path}.durationSec`);
  if (!durationSec.ok) return durationSec;
  const speedMultiplier = readNonNeg(raw, "speedMultiplier", 1, `${path}.speedMultiplier`);
  if (!speedMultiplier.ok) return speedMultiplier;
  return ok({
    kind: "golden_prompt",
    id: id.value,
    phase: phase.value,
    remainingSec: seconds(remainingSec.value),
    durationSec: seconds(durationSec.value),
    speedMultiplier: Math.max(1, speedMultiplier.value),
  });
}

/** Validates an ActiveEvent (incident, golden_prompt, or null). */
export function validateActiveEvent(
  raw: unknown,
  path: string,
): Result<ActiveEvent, SaveParseError> {
  if (raw === null || raw === undefined) return ok(null);
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object or null`);
  if (raw["kind"] === "incident") return validateIncidentState(raw, path);
  if (raw["kind"] === "golden_prompt") return validateGoldenPromptState(raw, path);
  return corrupt(`${path}.kind must be "incident" or "golden_prompt"`);
}

/** Validates a PendingEventWarning or null. */
export function validatePendingWarning(
  raw: unknown,
  path: string,
): Result<PendingEventWarning | null, SaveParseError> {
  if (raw === null || raw === undefined) return ok(null);
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object or null`);
  const kind = pickLiteral(raw["kind"], EVENT_WARNING_KINDS, `${path}.kind`);
  if (!kind.ok) return kind;
  const message = requireStr(raw, "message", `${path}.message`);
  if (!message.ok) return message;
  const remainingSec = readNonNeg(raw, "remainingSec", 0, `${path}.remainingSec`);
  if (!remainingSec.ok) return remainingSec;
  const bugIdRaw = raw["incidentBugId"];
  if (bugIdRaw !== undefined && typeof bugIdRaw !== "string") {
    return corrupt(`${path}.incidentBugId must be a string`);
  }
  const scriptedRaw = raw["incidentScripted"];
  if (scriptedRaw !== undefined && typeof scriptedRaw !== "boolean") {
    return corrupt(`${path}.incidentScripted must be a boolean`);
  }
  return ok({
    kind: kind.value,
    message: message.value,
    remainingSec: seconds(remainingSec.value),
    ...(bugIdRaw !== undefined ? { incidentBugId: bugIdRaw } : {}),
    ...(scriptedRaw !== undefined ? { incidentScripted: scriptedRaw } : {}),
  });
}

/** Validates a JobHopOfferState or null. */
export function validateJobHopOffer(
  raw: unknown,
  path: string,
): Result<JobHopOfferState | null, SaveParseError> {
  if (raw === null || raw === undefined) return ok(null);
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object or null`);
  const fromAct = pickActNumber(raw["fromAct"], `${path}.fromAct`);
  if (!fromAct.ok) return fromAct;
  const toAct = pickActNumber(raw["toAct"], `${path}.toAct`);
  if (!toAct.ok) return toAct;
  const perkChoices = readStrArray(raw, "perkChoices", [], `${path}.perkChoices`);
  if (!perkChoices.ok) return perkChoices;
  const offeredAtSec = readNonNeg(raw, "offeredAtSec", 0, `${path}.offeredAtSec`);
  if (!offeredAtSec.ok) return offeredAtSec;
  return ok({
    fromAct: fromAct.value,
    toAct: toAct.value,
    perkChoices: perkChoices.value,
    offeredAtSec: seconds(offeredAtSec.value),
  });
}

/** Validates an ActiveChallengeState or null (backwards-compatible default null). */
export function validateActiveChallenge(
  raw: unknown,
  path: string,
): Result<ActiveChallengeState | null, SaveParseError> {
  if (raw === null || raw === undefined) return ok(null);
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object or null`);
  const id = requireStr(raw, "id", `${path}.id`);
  if (!id.ok) return id;
  const kind = pickLiteral(raw["kind"], CHALLENGE_KINDS, `${path}.kind`);
  if (!kind.ok) return kind;
  const title = requireStr(raw, "title", `${path}.title`);
  if (!title.ok) return title;
  const description = requireStr(raw, "description", `${path}.description`);
  if (!description.ok) return description;
  const remainingSec = readNonNeg(raw, "remainingSec", 0, `${path}.remainingSec`);
  if (!remainingSec.ok) return remainingSec;
  const durationSec = readNonNeg(raw, "durationSec", 1, `${path}.durationSec`);
  if (!durationSec.ok) return durationSec;
  const progress = readClampedInt(raw, "progress", 0, `${path}.progress`, 0);
  if (!progress.ok) return progress;
  const target = readClampedInt(raw, "target", 1, `${path}.target`, 1);
  if (!target.ok) return target;
  const rewardDollars = readNonNeg(raw, "rewardDollars", 0, `${path}.rewardDollars`);
  if (!rewardDollars.ok) return rewardDollars;
  const rewardXp = readNonNeg(raw, "rewardXp", 0, `${path}.rewardXp`);
  if (!rewardXp.ok) return rewardXp;
  return ok({
    id: id.value,
    kind: kind.value,
    title: title.value,
    description: description.value,
    remainingSec: seconds(remainingSec.value),
    durationSec: seconds(Math.max(1, durationSec.value)),
    progress: Math.min(progress.value, target.value),
    target: target.value,
    rewardDollars: dollars(rewardDollars.value),
    rewardXp: xp(rewardXp.value),
  });
}
