import { ok } from "../assert";
import type { Result } from "../assert";
import type {
  CharacterId,
  CharacterStatus,
  SquawkChannelId,
  SquawkChannelState,
  SquawkState,
} from "../squawk-types";
import { seconds } from "../units";
import {
  corrupt,
  isPlainObject,
  pickLiteral,
  readClampedInt,
  readNullableNonNeg,
  readStrArray,
  validateArray,
} from "./guard-utils";
import type { SaveParseError } from "./guard-utils";
import {
  CHARACTER_IDS,
  DM_DECISION_KINDS,
  parseChannelId,
  validateDmDecision,
  validateSquawkBanner,
  validateSquawkMessage,
} from "./validate-squawk-items";

const CHARACTER_STATUSES = [
  "online",
  "ooo",
  "laid_off",
  "typing",
] as const satisfies readonly CharacterStatus[];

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

type SquawkMetaSlice = Pick<
  SquawkState,
  | "lastCalmBannerAtSec"
  | "lastRateLimitChatterAtSec"
  | "lastAmbientBanterAtSec"
  | "lastDmDecisionAtSec"
  | "recentLineIds"
>;

function validateLastDmDecisionKind(
  raw: unknown,
  fallback: SquawkState["lastDmDecisionKind"],
): Result<SquawkState["lastDmDecisionKind"], SaveParseError> {
  if (raw === undefined) return ok(fallback);
  if (raw === null) return ok(null);
  return pickLiteral(raw, DM_DECISION_KINDS, "squawk.lastDmDecisionKind");
}

function validateSquawkMeta(
  raw: Record<string, unknown>,
  defaults: SquawkState,
): Result<SquawkMetaSlice, SaveParseError> {
  const lastCalm = readNullableSec(raw, "lastCalmBannerAtSec", defaults.lastCalmBannerAtSec);
  if (!lastCalm.ok) return lastCalm;
  const lastRate = readNullableSec(
    raw,
    "lastRateLimitChatterAtSec",
    defaults.lastRateLimitChatterAtSec,
  );
  if (!lastRate.ok) return lastRate;
  const lastAmbient = readNullableSec(
    raw,
    "lastAmbientBanterAtSec",
    defaults.lastAmbientBanterAtSec,
  );
  if (!lastAmbient.ok) return lastAmbient;
  const lastDm = readNullableSec(raw, "lastDmDecisionAtSec", defaults.lastDmDecisionAtSec);
  if (!lastDm.ok) return lastDm;
  const recentLineIds = readStrArray(
    raw,
    "recentLineIds",
    defaults.recentLineIds,
    "squawk.recentLineIds",
  );
  if (!recentLineIds.ok) return recentLineIds;
  return ok({
    lastCalmBannerAtSec: lastCalm.value,
    lastRateLimitChatterAtSec: lastRate.value,
    lastAmbientBanterAtSec: lastAmbient.value,
    lastDmDecisionAtSec: lastDm.value,
    recentLineIds: recentLineIds.value,
  });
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
  const lastDmDecisionKind = validateLastDmDecisionKind(
    raw["lastDmDecisionKind"],
    defaults.lastDmDecisionKind,
  );
  if (!lastDmDecisionKind.ok) return lastDmDecisionKind;
  const meta = validateSquawkMeta(raw, defaults);
  if (!meta.ok) return meta;
  return ok({
    channels: channels.value,
    roster: roster.value,
    activeBanners: activeBanners.value,
    pendingDmDecision: pendingDmDecision.value,
    lastDmDecisionKind: lastDmDecisionKind.value,
    ...meta.value,
  });
}
