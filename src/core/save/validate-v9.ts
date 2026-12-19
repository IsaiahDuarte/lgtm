import type { BugType } from "../domain-types";
import type { OrgState, TeachOfferState, TeachState, V9State } from "../state-v9";
import { seconds } from "../units";
import { isFiniteNumber, isPlainObject } from "./guard-utils";
import { lenientBool, lenientInt, lenientNumber } from "./validate-v6-parts";
import {
  hydrateEndlessOrgState,
  hydrateEscalations,
  hydrateRoleSeats,
  hydrateRoutingMap,
  VALID_BUG_TYPES,
} from "./validate-v9-parts";

function parseBugType(raw: unknown): BugType | null {
  for (const bt of VALID_BUG_TYPES) {
    if (raw === bt) return bt;
  }
  return null;
}

function hydrateCatchesMap(raw: unknown): Readonly<Partial<Record<BugType, number>>> {
  if (!isPlainObject(raw)) return {};
  const out: Partial<Record<BugType, number>> = {};
  for (const bt of VALID_BUG_TYPES) {
    const val = raw[bt];
    if (isFiniteNumber(val) && val > 0) {
      out[bt] = Math.trunc(val);
    }
  }
  return out;
}

function hydrateBugTypeList(raw: unknown): readonly BugType[] {
  if (!Array.isArray(raw)) return [];
  const out: BugType[] = [];
  for (const item of raw) {
    const bt = parseBugType(item);
    if (bt !== null && !out.includes(bt)) out.push(bt);
  }
  return out;
}

function hydrateTeachOffer(raw: unknown): TeachOfferState | null {
  if (!isPlainObject(raw)) return null;
  const ruleId =
    typeof raw["ruleId"] === "string" && raw["ruleId"].length > 0 ? raw["ruleId"] : null;
  const bugType = parseBugType(raw["bugType"]);
  if (ruleId === null || bugType === null) return null;
  return {
    ruleId,
    bugType,
    offeredAtSec: seconds(lenientNumber(raw, "offeredAtSec", 0, 0)),
  };
}

function hydrateTeachState(raw: unknown, defaults: TeachState): TeachState {
  if (!isPlainObject(raw)) return defaults;
  const unlockedRuleIds: string[] = [];
  if (Array.isArray(raw["unlockedRuleIds"])) {
    for (const item of raw["unlockedRuleIds"]) {
      if (typeof item === "string" && item.length > 0 && !unlockedRuleIds.includes(item)) {
        unlockedRuleIds.push(item);
      }
    }
  }
  return {
    catchesByBugType: hydrateCatchesMap(raw["catchesByBugType"]),
    pendingOffer: hydrateTeachOffer(raw["pendingOffer"]),
    queuedOffers: hydrateBugTypeList(raw["queuedOffers"]),
    unlockedRuleIds,
    unlockedBugTypes: hydrateBugTypeList(raw["unlockedBugTypes"]),
    autoFixedCount: lenientInt(raw, "autoFixedCount", defaults.autoFixedCount, 0),
    priyaCaughtCount: lenientInt(raw, "priyaCaughtCount", defaults.priyaCaughtCount, 0),
    priyaTrust: lenientInt(raw, "priyaTrust", defaults.priyaTrust, 0, 100),
    priyaSkipsBoilerplate: lenientBool(
      raw,
      "priyaSkipsBoilerplate",
      defaults.priyaSkipsBoilerplate,
    ),
  };
}

function hydrateOrgState(raw: unknown, defaults: OrgState): OrgState {
  if (!isPlainObject(raw)) return defaults;
  const lastEscRaw = raw["lastEscalationAtSec"];
  const lastEscalationAtSec =
    isFiniteNumber(lastEscRaw) && lastEscRaw >= 0 ? seconds(lastEscRaw) : null;
  return {
    seats: hydrateRoleSeats(raw["seats"], defaults.seats),
    routing: hydrateRoutingMap(raw["routing"], defaults.routing),
    escalations: hydrateEscalations(raw["escalations"]),
    fineTuneLevel: lenientInt(raw, "fineTuneLevel", defaults.fineTuneLevel, 0),
    escalationsResolved: lenientInt(raw, "escalationsResolved", defaults.escalationsResolved, 0),
    fixerIncidentsHandled: lenientInt(
      raw,
      "fixerIncidentsHandled",
      defaults.fixerIncidentsHandled,
      0,
    ),
    lastEscalationAtSec,
  };
}

/**
 * Leniently validates and hydrates the `state.v9` root slice.
 * Never returns a corrupt save error so legacy v1/v2/v3 saves migrate silently with sensible defaults.
 */
export function validateV9Section(raw: unknown, defaults: V9State): V9State {
  if (!isPlainObject(raw)) return defaults;
  return {
    promptLatchActive: lenientBool(raw, "promptLatchActive", defaults.promptLatchActive),
    collapsedBoilerplateReview: lenientBool(
      raw,
      "collapsedBoilerplateReview",
      defaults.collapsedBoilerplateReview,
    ),
    teach: hydrateTeachState(raw["teach"], defaults.teach),
    org: hydrateOrgState(raw["org"], defaults.org),
    endless: hydrateEndlessOrgState(raw["endless"], defaults.endless),
  };
}
