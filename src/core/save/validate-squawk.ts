import { ok } from "../assert";
import type { Result } from "../assert";
import type {
  CharacterId,
  CharacterStatus,
  SquawkBanner,
  SquawkChannelId,
  SquawkChannelState,
  SquawkDmDecision,
  SquawkDmDecisionKind,
  SquawkMessage,
  SquawkPublicChannelId,
  SquawkState,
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
  readNullableNonNeg,
  requireStr,
  validateArray,
} from "./guard-utils";
import type { SaveParseError } from "./guard-utils";

const CHARACTER_IDS = [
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

const CHARACTER_STATUSES = [
  "online",
  "ooo",
  "laid_off",
  "typing",
] as const satisfies readonly CharacterStatus[];

const DM_DECISION_KINDS = [
  "review_request",
  "eod_demo",
  "skip_tests",
  "job_offer",
] as const satisfies readonly SquawkDmDecisionKind[];

const BANNER_PRIORITIES = ["normal", "urgent"] as const;

function parseChannelId(raw: unknown, path: string): Result<SquawkChannelId, SaveParseError> {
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

function validateSquawkMessage(raw: unknown, path: string): Result<SquawkMessage, SaveParseError> {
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

function validateChannelState(
  raw: unknown,
  path: string,
): Result<SquawkChannelState, SaveParseError> {
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object`);
  const unreadCount = readClampedInt(raw, "unreadCount", 0, `${path}.unreadCount`, 0);
  if (!unreadCount.ok) return unreadCount;
  const mentionCount = readClampedInt(raw, "mentionCount", 0, `${path}.mentionCount`, 0);
  if (!mentionCount.ok) return mentionCount;
  const messages = validateArray(
    raw["messages"] === undefined ? [] : raw["messages"],
    `${path}.messages`,
    validateSquawkMessage,
  );
  if (!messages.ok) return messages;
  return ok({
    unreadCount: unreadCount.value,
    mentionCount: mentionCount.value,
    messages: messages.value,
  });
}

function validateSquawkBanner(raw: unknown, path: string): Result<SquawkBanner, SaveParseError> {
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

function validateDmDecision(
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

function validateRoster(
  raw: unknown,
  defaults: Readonly<Record<CharacterId, CharacterStatus>>,
): Result<Readonly<Record<CharacterId, CharacterStatus>>, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  if (!isPlainObject(raw)) return corrupt("squawk.roster must be an object");
  const out: Record<CharacterId, CharacterStatus> = { ...defaults };
  for (const id of CHARACTER_IDS) {
    const val = raw[id];
    if (val === undefined) continue;
    const parsed = pickLiteral(val, CHARACTER_STATUSES, `squawk.roster.${id}`);
    if (!parsed.ok) return parsed;
    out[id] = parsed.value;
  }
  return ok(out);
}

function validateChannels(
  raw: unknown,
  defaults: Readonly<Partial<Record<SquawkChannelId, SquawkChannelState>>>,
): Result<Readonly<Partial<Record<SquawkChannelId, SquawkChannelState>>>, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  if (!isPlainObject(raw)) return corrupt("squawk.channels must be an object");
  const out: Partial<Record<SquawkChannelId, SquawkChannelState>> = { ...defaults };
  for (const [key, value] of Object.entries(raw)) {
    const channelId = parseChannelId(key, `squawk.channels.${key}`);
    if (!channelId.ok) return channelId;
    const channel = validateChannelState(value, `squawk.channels.${key}`);
    if (!channel.ok) return channel;
    out[channelId.value] = channel.value;
  }
  return ok(out);
}

function readNullableSec(
  raw: Record<string, unknown>,
  key: string,
  fallback: SquawkState["lastCalmBannerAtSec"],
): Result<SquawkState["lastCalmBannerAtSec"], SaveParseError> {
  const value = readNullableNonNeg(raw, key, fallback, `squawk.${key}`);
  if (!value.ok) return value;
  return ok(value.value === null ? null : seconds(value.value));
}

/** Validates and clamps SquawkState, merging missing fields from defaults. */
export function validateSquawkState(
  raw: Record<string, unknown> | undefined,
  defaults: SquawkState,
): Result<SquawkState, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  const channels = validateChannels(raw["channels"], defaults.channels);
  if (!channels.ok) return channels;
  const roster = validateRoster(raw["roster"], defaults.roster);
  if (!roster.ok) return roster;
  const activeBanners =
    raw["activeBanners"] === undefined
      ? ok(defaults.activeBanners)
      : validateArray(raw["activeBanners"], "squawk.activeBanners", validateSquawkBanner);
  if (!activeBanners.ok) return activeBanners;
  const pendingDmDecision =
    raw["pendingDmDecision"] === undefined
      ? ok(defaults.pendingDmDecision)
      : validateDmDecision(raw["pendingDmDecision"], "squawk.pendingDmDecision");
  if (!pendingDmDecision.ok) return pendingDmDecision;
  const lastCalm = readNullableSec(raw, "lastCalmBannerAtSec", defaults.lastCalmBannerAtSec);
  if (!lastCalm.ok) return lastCalm;
  const lastRate = readNullableSec(
    raw,
    "lastRateLimitChatterAtSec",
    defaults.lastRateLimitChatterAtSec,
  );
  if (!lastRate.ok) return lastRate;
  return ok({
    channels: channels.value,
    roster: roster.value,
    activeBanners: activeBanners.value,
    pendingDmDecision: pendingDmDecision.value,
    lastCalmBannerAtSec: lastCalm.value,
    lastRateLimitChatterAtSec: lastRate.value,
  });
}
