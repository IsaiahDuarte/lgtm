import { ok } from "../assert";
import type { Result } from "../assert";
import type {
  CharacterId,
  SquawkBanner,
  SquawkChannelId,
  SquawkDmDecision,
  SquawkDmDecisionKind,
  SquawkMessage,
  SquawkPublicChannelId,
  SquawkTemplateVars,
} from "../squawk-types";
import { seconds } from "../units";
import {
  corrupt,
  isFiniteNumber,
  isForbiddenKey,
  isPlainObject,
  pickLiteral,
  readClampedInt,
  readIntMap,
  readNonNeg,
  requireStr,
} from "./guard-utils";
import type { SaveParseError } from "./guard-utils";

/** Valid Squawk character IDs for save validation. */
export const CHARACTER_IDS = [
  "dana",
  "priya",
  "marcus",
  "theo",
  "quill",
  "deploy-bot",
  "pagerbell",
  "quill-bot",
  "standup-bot",
  "player",
] as const satisfies readonly CharacterId[];

const PUBLIC_CHANNEL_IDS = [
  "general",
  "eng",
  "incidents",
  "deploys",
  "random",
  "ai-adoption",
] as const satisfies readonly SquawkPublicChannelId[];

/** Valid coworker DM decision kinds for save validation. */
export const DM_DECISION_KINDS = [
  "review_request",
  "eod_demo",
  "skip_tests",
  "clean_ship",
  "prompt_sprint",
  "job_offer",
] as const satisfies readonly SquawkDmDecisionKind[];

const BANNER_PRIORITIES = ["normal", "urgent"] as const;

/** Parses a public or DM Squawk channel ID string. */
export function parseChannelId(
  raw: unknown,
  path: string,
): Result<SquawkChannelId, SaveParseError> {
  if (typeof raw !== "string") return corrupt(`${path} must be a string`);
  for (const pub of PUBLIC_CHANNEL_IDS) {
    if (raw === pub) return ok(pub);
  }
  if (raw.startsWith("dm:")) {
    const suffix = raw.slice(3);
    for (const id of CHARACTER_IDS) {
      if (suffix === id) return ok<SquawkChannelId>(`dm:${id}`);
    }
  }
  return corrupt(`${path} is not a valid Squawk channel id`);
}

function validateTemplateVars(
  raw: unknown,
  path: string,
): Result<SquawkTemplateVars | undefined, SaveParseError> {
  if (raw === undefined) return ok(undefined);
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object`);
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (isForbiddenKey(key)) return corrupt(`${path} contains forbidden key ${key}`);
    if (typeof value === "string" || isFiniteNumber(value)) {
      out[key] = value;
      continue;
    }
    return corrupt(`${path}.${key} must be a string or finite number`);
  }
  return ok(out);
}

/** Validates a single SquawkMessage entry. */
export function validateSquawkMessage(
  raw: unknown,
  path: string,
): Result<SquawkMessage, SaveParseError> {
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object`);
  const id = requireStr(raw, "id", `${path}.id`);
  if (!id.ok) return id;
  const sender = pickLiteral(raw["sender"], CHARACTER_IDS, `${path}.sender`);
  if (!sender.ok) return sender;
  const lineId = requireStr(raw, "lineId", `${path}.lineId`);
  if (!lineId.ok) return lineId;
  const vars = validateTemplateVars(raw["vars"], `${path}.vars`);
  if (!vars.ok) return vars;
  const createdAtSec = readNonNeg(raw, "createdAtSec", 0, `${path}.createdAtSec`);
  if (!createdAtSec.ok) return createdAtSec;
  const reactions = readIntMap(raw, "reactions", {}, `${path}.reactions`);
  if (!reactions.ok) return reactions;
  return ok({
    id: id.value,
    sender: sender.value,
    lineId: lineId.value,
    ...(vars.value !== undefined ? { vars: vars.value } : {}),
    createdAtSec: seconds(createdAtSec.value),
    reactions: reactions.value,
  });
}

/** Validates a single SquawkBanner entry. */
export function validateSquawkBanner(
  raw: unknown,
  path: string,
): Result<SquawkBanner, SaveParseError> {
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object`);
  const id = requireStr(raw, "id", `${path}.id`);
  if (!id.ok) return id;
  const messageId = requireStr(raw, "messageId", `${path}.messageId`);
  if (!messageId.ok) return messageId;
  const channelId = parseChannelId(raw["channelId"], `${path}.channelId`);
  if (!channelId.ok) return channelId;
  const sender = pickLiteral(raw["sender"], CHARACTER_IDS, `${path}.sender`);
  if (!sender.ok) return sender;
  const lineId = requireStr(raw, "lineId", `${path}.lineId`);
  if (!lineId.ok) return lineId;
  const vars = validateTemplateVars(raw["vars"], `${path}.vars`);
  if (!vars.ok) return vars;
  const count = readClampedInt(raw, "count", 1, `${path}.count`, 1);
  if (!count.ok) return count;
  const createdAtSec = readNonNeg(raw, "createdAtSec", 0, `${path}.createdAtSec`);
  if (!createdAtSec.ok) return createdAtSec;
  const priority = pickLiteral(raw["priority"], BANNER_PRIORITIES, `${path}.priority`);
  if (!priority.ok) return priority;
  return ok({
    id: id.value,
    messageId: messageId.value,
    channelId: channelId.value,
    sender: sender.value,
    lineId: lineId.value,
    ...(vars.value !== undefined ? { vars: vars.value } : {}),
    count: count.value,
    createdAtSec: seconds(createdAtSec.value),
    priority: priority.value,
  });
}

/** Validates a nullable SquawkDmDecision entry. */
export function validateDmDecision(
  raw: unknown,
  path: string,
): Result<SquawkDmDecision | null, SaveParseError> {
  if (raw === null || raw === undefined) return ok(null);
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object or null`);
  const id = requireStr(raw, "id", `${path}.id`);
  if (!id.ok) return id;
  const kind = pickLiteral(raw["kind"], DM_DECISION_KINDS, `${path}.kind`);
  if (!kind.ok) return kind;
  const sender = pickLiteral(raw["sender"], CHARACTER_IDS, `${path}.sender`);
  if (!sender.ok) return sender;
  const lineId = requireStr(raw, "lineId", `${path}.lineId`);
  if (!lineId.ok) return lineId;
  const vars = validateTemplateVars(raw["vars"], `${path}.vars`);
  if (!vars.ok) return vars;
  const acceptLabel = requireStr(raw, "acceptLabel", `${path}.acceptLabel`);
  if (!acceptLabel.ok) return acceptLabel;
  const declineLabel = requireStr(raw, "declineLabel", `${path}.declineLabel`);
  if (!declineLabel.ok) return declineLabel;
  const createdAtSec = readNonNeg(raw, "createdAtSec", 0, `${path}.createdAtSec`);
  if (!createdAtSec.ok) return createdAtSec;
  return ok({
    id: id.value,
    kind: kind.value,
    sender: sender.value,
    lineId: lineId.value,
    ...(vars.value !== undefined ? { vars: vars.value } : {}),
    acceptLabel: acceptLabel.value,
    declineLabel: declineLabel.value,
    createdAtSec: seconds(createdAtSec.value),
  });
}
