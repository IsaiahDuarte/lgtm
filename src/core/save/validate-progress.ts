import { ok } from "../assert";
import type { Result } from "../assert";
import type { FlowState, SprintState, StatsState, UpgradesState } from "../state";
import { hunkCount, ratio, seconds } from "../units";
import {
  readBool,
  readClampedInt,
  readFinite,
  readIntMap,
  readNonNeg,
  readNullableStr,
  readSection,
  readStrArray,
} from "./guard-utils";
import type { SaveParseError } from "./guard-utils";

const SPRINT_COUNT_KEYS = [
  "ticketsCompleted",
  "hunksCommittedInTicket",
  "hunksRequiredForTicket",
  "backlogIndex",
] as const;

type SprintCountKey = (typeof SPRINT_COUNT_KEYS)[number];

function validateSprintCounts(
  raw: Record<string, unknown>,
  defaults: SprintState,
): Result<Record<SprintCountKey, number>, SaveParseError> {
  const counts: Record<SprintCountKey, number> = {
    ticketsCompleted: defaults.ticketsCompleted,
    hunksCommittedInTicket: defaults.hunksCommittedInTicket,
    hunksRequiredForTicket: defaults.hunksRequiredForTicket,
    backlogIndex: defaults.backlogIndex,
  };
  for (const key of SPRINT_COUNT_KEYS) {
    const result = readClampedInt(raw, key, defaults[key], `sprint.${key}`, 0);
    if (!result.ok) return result;
    counts[key] = result.value;
  }
  return ok(counts);
}

/** Validates SprintState. */
export function validateSprint(
  raw: Record<string, unknown> | undefined,
  defaults: SprintState,
): Result<SprintState, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  const activeTicketId = readNullableStr(
    raw,
    "activeTicketId",
    defaults.activeTicketId,
    "sprint.activeTicketId",
  );
  if (!activeTicketId.ok) return activeTicketId;
  const counts = validateSprintCounts(raw, defaults);
  if (!counts.ok) return counts;
  const backlogOrder = readStrArray(
    raw,
    "backlogOrder",
    defaults.backlogOrder,
    "sprint.backlogOrder",
  );
  if (!backlogOrder.ok) return backlogOrder;
  const shippedTicketIds = readStrArray(
    raw,
    "shippedTicketIds",
    defaults.shippedTicketIds,
    "sprint.shippedTicketIds",
  );
  if (!shippedTicketIds.ok) return shippedTicketIds;
  return ok({
    activeTicketId: activeTicketId.value,
    ticketsCompleted: counts.value.ticketsCompleted,
    hunksCommittedInTicket: hunkCount(counts.value.hunksCommittedInTicket),
    hunksRequiredForTicket: hunkCount(counts.value.hunksRequiredForTicket),
    backlogOrder: backlogOrder.value,
    backlogIndex: counts.value.backlogIndex,
    shippedTicketIds: shippedTicketIds.value,
  });
}

/** Validates FlowState, clamping meter into [0, 1]. */
export function validateFlow(
  raw: Record<string, unknown> | undefined,
  defaults: FlowState,
): Result<FlowState, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  const meter = readFinite(raw, "meter", defaults.meter, "flow.meter");
  if (!meter.ok) return meter;
  const remaining = readNonNeg(
    raw,
    "activeRemainingSec",
    defaults.activeRemainingSec,
    "flow.activeRemainingSec",
  );
  if (!remaining.ok) return remaining;
  const duration = readNonNeg(raw, "durationSec", defaults.durationSec, "flow.durationSec");
  if (!duration.ok) return duration;
  return ok({
    meter: ratio(meter.value),
    activeRemainingSec: seconds(remaining.value),
    durationSec: seconds(duration.value),
  });
}

/** Validates UpgradesState including tools, skills, practices, and toggles. */
export function validateUpgrades(
  raw: Record<string, unknown> | undefined,
  defaults: UpgradesState,
): Result<UpgradesState, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  const tools = readIntMap(raw, "tools", {}, "upgrades.tools");
  if (!tools.ok) return tools;
  const skills = readIntMap(raw, "skills", {}, "upgrades.skills");
  if (!skills.ok) return skills;
  const practices = readIntMap(raw, "practices", {}, "upgrades.practices");
  if (!practices.ok) return practices;
  const togglesRaw = readSection(raw, "toggles");
  if (!togglesRaw.ok) return togglesRaw;
  const togglesObj = togglesRaw.value ?? {};
  const yoloMode = readBool(
    togglesObj,
    "yoloMode",
    defaults.toggles.yoloMode,
    "upgrades.toggles.yoloMode",
  );
  if (!yoloMode.ok) return yoloMode;
  const fridayDeploys = readBool(
    togglesObj,
    "fridayDeploys",
    defaults.toggles.fridayDeploys,
    "upgrades.toggles.fridayDeploys",
  );
  if (!fridayDeploys.ok) return fridayDeploys;
  return ok({
    tools: tools.value,
    skills: skills.value,
    practices: practices.value,
    toggles: { yoloMode: yoloMode.value, fridayDeploys: fridayDeploys.value },
  });
}

const STAT_INT_KEYS = [
  "hunksAccepted",
  "hunksReviewed",
  "bugsCaughtByReview",
  "bugsCaughtByCi",
  "bugsShipped",
  "incidentsSurvived",
  "commitsLanded",
  "prsMerged",
  "ticketsShipped",
  "goldenPromptsTapped",
  "flowStatesTriggered",
] as const;

type StatIntKey = (typeof STAT_INT_KEYS)[number];

function validateStatCounts(
  raw: Record<string, unknown>,
  defaults: StatsState,
): Result<Record<StatIntKey, number>, SaveParseError> {
  const counts: Record<StatIntKey, number> = {
    hunksAccepted: defaults.hunksAccepted,
    hunksReviewed: defaults.hunksReviewed,
    bugsCaughtByReview: defaults.bugsCaughtByReview,
    bugsCaughtByCi: defaults.bugsCaughtByCi,
    bugsShipped: defaults.bugsShipped,
    incidentsSurvived: defaults.incidentsSurvived,
    commitsLanded: defaults.commitsLanded,
    prsMerged: defaults.prsMerged,
    ticketsShipped: defaults.ticketsShipped,
    goldenPromptsTapped: defaults.goldenPromptsTapped,
    flowStatesTriggered: defaults.flowStatesTriggered,
  };
  for (const key of STAT_INT_KEYS) {
    const result = readClampedInt(raw, key, defaults[key], `stats.${key}`, 0);
    if (!result.ok) return result;
    counts[key] = result.value;
  }
  return ok(counts);
}

/** Validates StatsState and clamps all counters and timers >= 0. */
export function validateStats(
  raw: Record<string, unknown> | undefined,
  defaults: StatsState,
): Result<StatsState, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  const counts = validateStatCounts(raw, defaults);
  if (!counts.ok) return counts;
  const deadTimeSec = readNonNeg(raw, "deadTimeSec", defaults.deadTimeSec, "stats.deadTimeSec");
  if (!deadTimeSec.ok) return deadTimeSec;
  const activeTimeSec = readNonNeg(
    raw,
    "activeTimeSec",
    defaults.activeTimeSec,
    "stats.activeTimeSec",
  );
  if (!activeTimeSec.ok) return activeTimeSec;
  const milestones = readStrArray(
    raw,
    "achievedMilestones",
    defaults.achievedMilestones,
    "stats.achievedMilestones",
  );
  if (!milestones.ok) return milestones;
  return ok({
    ...counts.value,
    deadTimeSec: seconds(deadTimeSec.value),
    activeTimeSec: seconds(activeTimeSec.value),
    achievedMilestones: milestones.value,
  });
}
