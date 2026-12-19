import { ok } from "../assert";
import type { Result } from "../assert";
import type { StatsState } from "../state";
import { dollars, seconds, xp } from "../units";
import {
  pickLiteral,
  readBool,
  readClampedInt,
  readNonNeg,
  readNullableNonNeg,
  readStrArray,
  validateArray,
} from "./guard-utils";
import type { SaveParseError } from "./guard-utils";
import { GAME_ENDING_IDS, INCIDENT_TIER_VALUES } from "./validate-v1-extras";

const STAT_INT_KEYS = [
  "hunksAccepted",
  "hunksReviewed",
  "hunksLgtmed",
  "bugsCaughtByReview",
  "bugsCaughtByCi",
  "bugsShipped",
  "incidentsSurvived",
  "commitsLanded",
  "prsMerged",
  "ticketsShipped",
  "careerTicketsShipped",
  "goldenPromptsTapped",
  "flowStatesTriggered",
  "lgtmStreak",
  "maxLgtmStreak",
  "eagleEyeStreak",
  "maxEagleEyeStreak",
  "cleanShipStreak",
  "maxCleanShipStreak",
  "buggyPrsShippedUnreviewed",
  "fridayDeploysShipped",
  "yoloHunksAccepted",
  "rmRfSurvived",
  "leakedKeysRotated",
  "mergeConflictsResolved",
  "offlineCatchupsClaimed",
  "catWalkedKeyboard",
  "bestCombo",
] as const;

type StatIntKey = (typeof STAT_INT_KEYS)[number];

function createDefaultStatCounts(defaults: StatsState): Record<StatIntKey, number> {
  return {
    hunksAccepted: defaults.hunksAccepted,
    hunksReviewed: defaults.hunksReviewed,
    hunksLgtmed: defaults.hunksLgtmed,
    bugsCaughtByReview: defaults.bugsCaughtByReview,
    bugsCaughtByCi: defaults.bugsCaughtByCi,
    bugsShipped: defaults.bugsShipped,
    incidentsSurvived: defaults.incidentsSurvived,
    commitsLanded: defaults.commitsLanded,
    prsMerged: defaults.prsMerged,
    ticketsShipped: defaults.ticketsShipped,
    careerTicketsShipped: defaults.careerTicketsShipped,
    goldenPromptsTapped: defaults.goldenPromptsTapped,
    flowStatesTriggered: defaults.flowStatesTriggered,
    lgtmStreak: defaults.lgtmStreak,
    maxLgtmStreak: defaults.maxLgtmStreak,
    eagleEyeStreak: defaults.eagleEyeStreak,
    maxEagleEyeStreak: defaults.maxEagleEyeStreak,
    cleanShipStreak: defaults.cleanShipStreak,
    maxCleanShipStreak: defaults.maxCleanShipStreak,
    buggyPrsShippedUnreviewed: defaults.buggyPrsShippedUnreviewed,
    fridayDeploysShipped: defaults.fridayDeploysShipped,
    yoloHunksAccepted: defaults.yoloHunksAccepted,
    rmRfSurvived: defaults.rmRfSurvived,
    leakedKeysRotated: defaults.leakedKeysRotated,
    mergeConflictsResolved: defaults.mergeConflictsResolved,
    offlineCatchupsClaimed: defaults.offlineCatchupsClaimed,
    catWalkedKeyboard: defaults.catWalkedKeyboard,
    bestCombo: defaults.bestCombo,
  };
}

function validateStatCounts(
  raw: Record<string, unknown>,
  defaults: StatsState,
): Result<Record<StatIntKey, number>, SaveParseError> {
  const counts = createDefaultStatCounts(defaults);
  for (const key of STAT_INT_KEYS) {
    const result = readClampedInt(raw, key, defaults[key], `stats.${key}`, 0);
    if (!result.ok) return result;
    counts[key] = result.value;
  }
  return ok(counts);
}

type StatBaseExtras = Pick<
  StatsState,
  | "deadTimeSec"
  | "activeTimeSec"
  | "achievedMilestones"
  | "achievedIncidentTiers"
  | "sustainedHunksPerSec"
  | "thePrOpened"
>;

type StatCareerExtras = Pick<
  StatsState,
  | "act1ClearSec"
  | "act2ClearSec"
  | "v1ClearSec"
  | "v1Incidents"
  | "v1BugsShipped"
  | "v1EndingId"
  | "peakDollarsPerSec"
  | "bestMttrSec"
  | "debugUsed"
>;

function validateStatTiers(
  raw: Record<string, unknown>,
  defaults: StatsState,
): Result<StatsState["achievedIncidentTiers"], SaveParseError> {
  if (raw["achievedIncidentTiers"] === undefined) return ok(defaults.achievedIncidentTiers);
  return validateArray(raw["achievedIncidentTiers"], "stats.achievedIncidentTiers", (item, path) =>
    pickLiteral(item, INCIDENT_TIER_VALUES, path),
  );
}

function readNullableSeconds(
  raw: Record<string, unknown>,
  key: string,
  fallback: StatsState["act1ClearSec"],
): Result<StatsState["act1ClearSec"], SaveParseError> {
  const val = readNullableNonNeg(raw, key, fallback, `stats.${key}`);
  if (!val.ok) return val;
  return ok(val.value === null ? null : seconds(val.value));
}

function readNullableInt(
  raw: Record<string, unknown>,
  key: string,
  fallback: number | null,
): Result<number | null, SaveParseError> {
  const val = readNullableNonNeg(raw, key, fallback, `stats.${key}`);
  if (!val.ok) return val;
  return ok(val.value === null ? null : Math.trunc(val.value));
}

function validateNullableEndingId(
  raw: Record<string, unknown>,
  fallback: StatsState["v1EndingId"],
): Result<StatsState["v1EndingId"], SaveParseError> {
  const val = raw["v1EndingId"];
  if (val === undefined) return ok(fallback);
  if (val === null) return ok(null);
  return pickLiteral(val, GAME_ENDING_IDS, "stats.v1EndingId");
}

function validateStatBaseExtras(
  raw: Record<string, unknown>,
  defaults: StatsState,
): Result<StatBaseExtras, SaveParseError> {
  const deadTime = readNonNeg(raw, "deadTimeSec", defaults.deadTimeSec, "stats.deadTimeSec");
  if (!deadTime.ok) return deadTime;
  const activeTime = readNonNeg(
    raw,
    "activeTimeSec",
    defaults.activeTimeSec,
    "stats.activeTimeSec",
  );
  if (!activeTime.ok) return activeTime;
  const ms = readStrArray(
    raw,
    "achievedMilestones",
    defaults.achievedMilestones,
    "stats.achievedMilestones",
  );
  if (!ms.ok) return ms;
  const tiers = validateStatTiers(raw, defaults);
  if (!tiers.ok) return tiers;
  const sustained = readNonNeg(
    raw,
    "sustainedHunksPerSec",
    defaults.sustainedHunksPerSec,
    "stats.sustainedHunksPerSec",
  );
  if (!sustained.ok) return sustained;
  const thePrOpened = readBool(raw, "thePrOpened", defaults.thePrOpened, "stats.thePrOpened");
  if (!thePrOpened.ok) return thePrOpened;
  return ok({
    deadTimeSec: seconds(deadTime.value),
    activeTimeSec: seconds(activeTime.value),
    achievedMilestones: ms.value,
    achievedIncidentTiers: tiers.value,
    sustainedHunksPerSec: sustained.value,
    thePrOpened: thePrOpened.value,
  });
}

function validateStatCareerExtras(
  raw: Record<string, unknown>,
  defaults: StatsState,
): Result<StatCareerExtras, SaveParseError> {
  const act1ClearSec = readNullableSeconds(raw, "act1ClearSec", defaults.act1ClearSec);
  if (!act1ClearSec.ok) return act1ClearSec;
  const act2ClearSec = readNullableSeconds(raw, "act2ClearSec", defaults.act2ClearSec);
  if (!act2ClearSec.ok) return act2ClearSec;
  const v1ClearSec = readNullableSeconds(raw, "v1ClearSec", defaults.v1ClearSec);
  if (!v1ClearSec.ok) return v1ClearSec;
  const v1Incidents = readNullableInt(raw, "v1Incidents", defaults.v1Incidents);
  if (!v1Incidents.ok) return v1Incidents;
  const v1BugsShipped = readNullableInt(raw, "v1BugsShipped", defaults.v1BugsShipped);
  if (!v1BugsShipped.ok) return v1BugsShipped;
  const v1EndingId = validateNullableEndingId(raw, defaults.v1EndingId);
  if (!v1EndingId.ok) return v1EndingId;
  const peak = readNonNeg(
    raw,
    "peakDollarsPerSec",
    defaults.peakDollarsPerSec,
    "stats.peakDollarsPerSec",
  );
  if (!peak.ok) return peak;
  const bestMttrSec = readNullableSeconds(raw, "bestMttrSec", defaults.bestMttrSec);
  if (!bestMttrSec.ok) return bestMttrSec;
  const debugUsed = readBool(raw, "debugUsed", defaults.debugUsed, "stats.debugUsed");
  if (!debugUsed.ok) return debugUsed;
  return ok({
    act1ClearSec: act1ClearSec.value,
    act2ClearSec: act2ClearSec.value,
    v1ClearSec: v1ClearSec.value,
    v1Incidents: v1Incidents.value,
    v1BugsShipped: v1BugsShipped.value,
    v1EndingId: v1EndingId.value,
    peakDollarsPerSec: dollars(peak.value),
    bestMttrSec: bestMttrSec.value,
    debugUsed: debugUsed.value,
  });
}

/** Validates StatsState and clamps all counters, timers, and career milestones >= 0. */
export function validateStats(
  raw: Record<string, unknown> | undefined,
  defaults: StatsState,
): Result<StatsState, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  const counts = validateStatCounts(raw, defaults);
  if (!counts.ok) return counts;
  const baseExtras = validateStatBaseExtras(raw, defaults);
  if (!baseExtras.ok) return baseExtras;
  const careerExtras = validateStatCareerExtras(raw, defaults);
  if (!careerExtras.ok) return careerExtras;
  const lifetimeXp = readNonNeg(raw, "lifetimeXp", defaults.lifetimeXp, "stats.lifetimeXp");
  if (!lifetimeXp.ok) return lifetimeXp;
  return ok({
    ...counts.value,
    ...baseExtras.value,
    ...careerExtras.value,
    lifetimeXp: xp(lifetimeXp.value),
  });
}
