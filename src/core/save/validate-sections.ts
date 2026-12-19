import { ok } from "../assert";
import type { Result } from "../assert";
import type { CareerLevel } from "../domain-types";
import { RNG_STREAM_NAMES } from "../rng";
import type { RngState, RngStreamName } from "../rng";
import { DAY_DURATION_SEC } from "../state";
import type {
  ClockState,
  CurrenciesState,
  ModelState,
  PrestigeState,
  ProductState,
} from "../state";
import { arr, dollars, lessons, seconds, tokens, users, xp } from "../units";
import {
  corrupt,
  isFiniteNumber,
  isPlainObject,
  pickActNumber,
  pickLiteral,
  readBool,
  readClampedInt,
  readNonNeg,
  readStr,
  readStrArray,
} from "./guard-utils";
import type { SaveParseError } from "./guard-utils";

const CAREER_LEVELS = ["junior", "mid", "senior"] as const satisfies readonly CareerLevel[];

function parseRngStreamName(key: string): RngStreamName | null {
  for (const name of RNG_STREAM_NAMES) {
    if (key === name) return name;
  }
  return null;
}

/** Validates the required RngState section of a save. */
export function validateRngState(raw: unknown): Result<RngState, SaveParseError> {
  if (!isPlainObject(raw)) return corrupt("rng must be an object");
  const rawSeed = raw["seed"];
  if (!isFiniteNumber(rawSeed)) return corrupt("rng.seed must be a finite number");
  const counter = readClampedInt(raw, "counter", 0, "rng.counter", 0);
  if (!counter.ok) return counter;
  const rawStreams = raw["streams"];
  if (rawStreams === undefined) {
    return ok({ seed: Math.trunc(rawSeed) >>> 0, counter: counter.value, streams: {} });
  }
  if (!isPlainObject(rawStreams)) return corrupt("rng.streams must be an object");
  const streams: Partial<Record<RngStreamName, number>> = {};
  for (const [key, value] of Object.entries(rawStreams)) {
    const streamName = parseRngStreamName(key);
    if (streamName === null) return corrupt(`rng.streams contains unknown stream "${key}"`);
    if (!isFiniteNumber(value)) return corrupt(`rng.streams.${key} must be a finite number`);
    streams[streamName] = Math.max(0, Math.trunc(value));
  }
  return ok({ seed: Math.trunc(rawSeed) >>> 0, counter: counter.value, streams });
}

/** Validates ClockState and clamps time fields to sane bounds. */
export function validateClock(
  raw: Record<string, unknown> | undefined,
  defaults: ClockState,
): Result<ClockState, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  const elapsedSec = readNonNeg(raw, "elapsedSec", defaults.elapsedSec, "clock.elapsedSec");
  if (!elapsedSec.ok) return elapsedSec;
  const dayTimeRaw = readNonNeg(raw, "dayTimeSec", defaults.dayTimeSec, "clock.dayTimeSec");
  if (!dayTimeRaw.ok) return dayTimeRaw;
  const act = raw["act"] === undefined ? ok(defaults.act) : pickActNumber(raw["act"], "clock.act");
  if (!act.ok) return act;
  const careerLevel =
    raw["careerLevel"] === undefined
      ? ok(defaults.careerLevel)
      : pickLiteral(raw["careerLevel"], CAREER_LEVELS, "clock.careerLevel");
  if (!careerLevel.ok) return careerLevel;
  const tickCount = readClampedInt(raw, "tickCount", defaults.tickCount, "clock.tickCount", 0);
  if (!tickCount.ok) return tickCount;
  return ok({
    elapsedSec: seconds(elapsedSec.value),
    dayTimeSec: seconds(Math.min(DAY_DURATION_SEC, dayTimeRaw.value)),
    act: act.value,
    careerLevel: careerLevel.value,
    tickCount: tickCount.value,
  });
}

/** Validates CurrenciesState, clamping balances >= 0 and tokens into [0, tokenCap]. */
export function validateCurrencies(
  raw: Record<string, unknown> | undefined,
  defaults: CurrenciesState,
): Result<CurrenciesState, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  const d = readNonNeg(raw, "dollars", defaults.dollars, "currencies.dollars");
  if (!d.ok) return d;
  const cap = readNonNeg(raw, "tokenCap", defaults.tokenCap, "currencies.tokenCap");
  if (!cap.ok) return cap;
  const tok = readNonNeg(raw, "tokens", defaults.tokens, "currencies.tokens");
  if (!tok.ok) return tok;
  const refill = readNonNeg(
    raw,
    "tokenRefillPerSec",
    defaults.tokenRefillPerSec,
    "currencies.tokenRefillPerSec",
  );
  if (!refill.ok) return refill;
  const x = readNonNeg(raw, "xp", defaults.xp, "currencies.xp");
  if (!x.ok) return x;
  const l = readNonNeg(raw, "lessons", defaults.lessons, "currencies.lessons");
  if (!l.ok) return l;
  return ok({
    dollars: dollars(d.value),
    tokens: tokens(Math.min(cap.value, tok.value)),
    tokenCap: tokens(cap.value),
    tokenRefillPerSec: tokens(refill.value),
    xp: xp(x.value),
    lessons: lessons(l.value),
  });
}

/** Validates ProductState and clamps values >= 0. */
export function validateProduct(
  raw: Record<string, unknown> | undefined,
  defaults: ProductState,
): Result<ProductState, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  const u = readNonNeg(raw, "users", defaults.users, "product.users");
  if (!u.ok) return u;
  const a = readNonNeg(raw, "arr", defaults.arr, "product.arr");
  if (!a.ok) return a;
  const dps = readNonNeg(raw, "dollarsPerSec", defaults.dollarsPerSec, "product.dollarsPerSec");
  if (!dps.ok) return dps;
  return ok({ users: users(u.value), arr: arr(a.value), dollarsPerSec: dollars(dps.value) });
}

/** Validates PrestigeState and clamps counters >= 0. */
export function validatePrestige(
  raw: Record<string, unknown> | undefined,
  defaults: PrestigeState,
): Result<PrestigeState, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  const lifetimeArr = readNonNeg(raw, "lifetimeArr", defaults.lifetimeArr, "prestige.lifetimeArr");
  if (!lifetimeArr.ok) return lifetimeArr;
  const hops = readClampedInt(raw, "hops", defaults.hops, "prestige.hops", 0);
  if (!hops.ok) return hops;
  const perks = readStrArray(raw, "perks", defaults.perks, "prestige.perks");
  if (!perks.ok) return perks;
  return ok({ lifetimeArr: arr(lifetimeArr.value), hops: hops.value, perks: perks.value });
}

/** Validates ModelState. */
export function validateModel(
  raw: Record<string, unknown> | undefined,
  defaults: ModelState,
): Result<ModelState, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  const activeModelId = readStr(
    raw,
    "activeModelId",
    defaults.activeModelId,
    "model.activeModelId",
  );
  if (!activeModelId.ok) return activeModelId;
  const available = readStrArray(
    raw,
    "availableModelIds",
    defaults.availableModelIds,
    "model.availableModelIds",
  );
  if (!available.ok) return available;
  const unlocked = readStrArray(
    raw,
    "unlockedModelIds",
    defaults.unlockedModelIds,
    "model.unlockedModelIds",
  );
  if (!unlocked.ok) return unlocked;
  const dryCueShown = readBool(raw, "dryCueShown", defaults.dryCueShown, "model.dryCueShown");
  if (!dryCueShown.ok) return dryCueShown;
  return ok({
    activeModelId: activeModelId.value,
    availableModelIds: available.value,
    unlockedModelIds: unlocked.value,
    dryCueShown: dryCueShown.value,
  });
}
