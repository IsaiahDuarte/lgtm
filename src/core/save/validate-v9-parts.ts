import type { ModelTierRole } from "../content/schemas";
import type { BugType } from "../domain-types";
import type {
  AgentRoleId,
  EndlessOrgState,
  EscalationItem,
  EscalationReason,
  PlaybookId,
  PlaybookRoutingMap,
  PostmortemDraftState,
  QuarterlyOkrState,
  RoleSeatState,
  SquadConfigState,
} from "../state-v9";
import { seconds } from "../units";
import { isFiniteNumber, isPlainObject } from "./guard-utils";
import { lenientBool, lenientInt, lenientLiteral, lenientNumber } from "./validate-v6-parts";

const MODEL_TIERS: readonly ModelTierRole[] = ["starter", "fast", "workhorse", "heavy", "flagship"];
const AGENT_ROLES: readonly AgentRoleId[] = ["coder", "reviewer", "fixer", "planner", "release"];
const PLAYBOOK_IDS: readonly PlaybookId[] = ["ship_it", "two_key", "fan_out", "gatekeeper"];
const ESCALATION_REASONS: readonly EscalationReason[] = [
  "reviewer_disagreement",
  "low_confidence",
  "merge_conflict",
  "gatekeeper_risky",
  "critical_incident",
];
export const VALID_BUG_TYPES: readonly BugType[] = [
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
];

function hydrateOptionalTier(raw: unknown): ModelTierRole | null {
  if (raw === null || raw === undefined) return null;
  for (const tier of MODEL_TIERS) {
    if (raw === tier) return tier;
  }
  return null;
}

function hydrateOptionalBugType(raw: unknown): BugType | null {
  if (raw === null || raw === undefined) return null;
  for (const bt of VALID_BUG_TYPES) {
    if (raw === bt) return bt;
  }
  return null;
}

/** Hydrates a list of RoleSeatState entries leniently with fallback to defaults. */
export function hydrateRoleSeats(
  raw: unknown,
  defaults: readonly RoleSeatState[],
): readonly RoleSeatState[] {
  if (!Array.isArray(raw) || raw.length === 0) return defaults;
  const out: RoleSeatState[] = [];
  for (let i = 0; i < raw.length && out.length < 8; i += 1) {
    const item: unknown = raw[i];
    if (!isPlainObject(item)) continue;
    const seatId =
      typeof item["seatId"] === "string" && item["seatId"].length > 0
        ? item["seatId"]
        : `seat-${String(i + 1)}`;
    const role = lenientLiteral(item["role"], AGENT_ROLES, "coder");
    const tier = hydrateOptionalTier(item["tier"]);
    const enabled = lenientBool(item, "enabled", true);
    out.push({ seatId, role, tier, enabled });
  }
  return out.length > 0 ? out : defaults;
}

/** Hydrates PlaybookRoutingMap with defaults for missing/invalid entries. */
export function hydrateRoutingMap(raw: unknown, defaults: PlaybookRoutingMap): PlaybookRoutingMap {
  if (!isPlainObject(raw)) return defaults;
  return {
    boilerplate: lenientLiteral(raw["boilerplate"], PLAYBOOK_IDS, defaults.boilerplate),
    feature: lenientLiteral(raw["feature"], PLAYBOOK_IDS, defaults.feature),
    risky: lenientLiteral(raw["risky"], PLAYBOOK_IDS, defaults.risky),
    migration: lenientLiteral(raw["migration"], PLAYBOOK_IDS, defaults.migration),
  };
}

function hydrateEscalationItem(raw: unknown): EscalationItem | null {
  if (!isPlainObject(raw)) return null;
  const id = typeof raw["id"] === "string" && raw["id"].length > 0 ? raw["id"] : null;
  const ticketId =
    typeof raw["ticketId"] === "string" && raw["ticketId"].length > 0 ? raw["ticketId"] : null;
  if (id === null || ticketId === null) return null;
  const hunkId =
    typeof raw["hunkId"] === "string" && raw["hunkId"].length > 0 ? raw["hunkId"] : null;
  const filePath = typeof raw["filePath"] === "string" ? raw["filePath"] : "src/app.ts";
  const summary = typeof raw["summary"] === "string" ? raw["summary"] : "Escalation review needed";
  return {
    id,
    reason: lenientLiteral(raw["reason"], ESCALATION_REASONS, "low_confidence"),
    ticketId,
    hunkId,
    filePath,
    agentTier: lenientLiteral(raw["agentTier"], MODEL_TIERS, "fast"),
    confidencePct: lenientInt(raw, "confidencePct", 50, 0, 100),
    suspectedBugType: hydrateOptionalBugType(raw["suspectedBugType"]),
    summary,
    createdAtSec: seconds(lenientNumber(raw, "createdAtSec", 0, 0)),
    playbook: lenientLiteral(raw["playbook"], PLAYBOOK_IDS, "gatekeeper"),
  };
}

/** Hydrates queued escalation items, capping at 20 items. */
export function hydrateEscalations(raw: unknown): readonly EscalationItem[] {
  if (!Array.isArray(raw)) return [];
  const out: EscalationItem[] = [];
  for (const item of raw) {
    const hydrated = hydrateEscalationItem(item);
    if (hydrated !== null) out.push(hydrated);
    if (out.length >= 20) break;
  }
  return out;
}

function hydrateOkrState(raw: unknown): QuarterlyOkrState | null {
  if (!isPlainObject(raw)) return null;
  const okrId = typeof raw["okrId"] === "string" && raw["okrId"].length > 0 ? raw["okrId"] : null;
  if (okrId === null) return null;
  const title = typeof raw["title"] === "string" ? raw["title"] : okrId;
  const mutatorId = typeof raw["mutatorId"] === "string" ? raw["mutatorId"] : "none";
  const durationSec = seconds(lenientNumber(raw, "durationSec", 180, 10, 3600));
  return {
    quarterIndex: lenientInt(raw, "quarterIndex", 1, 1),
    okrId,
    title,
    mutatorId,
    remainingSec: seconds(lenientNumber(raw, "remainingSec", durationSec, 0, durationSec)),
    durationSec,
    progress: lenientInt(raw, "progress", 0, 0),
    target: lenientInt(raw, "target", 10, 1),
    streak: lenientInt(raw, "streak", 0, 0),
    completedQuarters: lenientInt(raw, "completedQuarters", 0, 0),
    failedIncidentsInQuarter: lenientInt(raw, "failedIncidentsInQuarter", 0, 0),
  };
}

function hydratePostmortemDraft(raw: unknown): PostmortemDraftState | null {
  if (!isPlainObject(raw)) return null;
  const id = typeof raw["id"] === "string" && raw["id"].length > 0 ? raw["id"] : null;
  const incidentId =
    typeof raw["incidentId"] === "string" && raw["incidentId"].length > 0
      ? raw["incidentId"]
      : null;
  if (id === null || incidentId === null || !Array.isArray(raw["options"])) return null;
  const options: string[] = [];
  for (const item of raw["options"]) {
    if (typeof item === "string" && item.length > 0) options.push(item);
  }
  if (options.length === 0) return null;
  return {
    id,
    incidentId,
    options: options.slice(0, 3),
    createdAtSec: seconds(lenientNumber(raw, "createdAtSec", 0, 0)),
  };
}

function hydrateSquads(
  raw: unknown,
  defaults: readonly SquadConfigState[],
): readonly SquadConfigState[] {
  if (!Array.isArray(raw) || raw.length === 0) return defaults;
  const fallback = defaults[0];
  if (fallback === undefined) return defaults;
  const out: SquadConfigState[] = [];
  for (let i = 0; i < raw.length && out.length < 4; i += 1) {
    const item: unknown = raw[i];
    if (!isPlainObject(item)) continue;
    const id =
      typeof item["id"] === "string" && item["id"].length > 0
        ? item["id"]
        : `squad-${String(i + 1)}`;
    const name =
      typeof item["name"] === "string" && item["name"].length > 0
        ? item["name"]
        : `Squad ${String(i + 1)}`;
    out.push({
      id,
      name,
      seats: hydrateRoleSeats(item["seats"], fallback.seats),
      routing: hydrateRoutingMap(item["routing"], fallback.routing),
    });
  }
  return out.length > 0 ? out : defaults;
}

/** Hydrates EndlessOrgState leniently from raw save data. */
export function hydrateEndlessOrgState(raw: unknown, defaults: EndlessOrgState): EndlessOrgState {
  if (!isPlainObject(raw)) return defaults;
  const perks: string[] = [];
  if (Array.isArray(raw["pickedPostmortemPerks"])) {
    for (const item of raw["pickedPostmortemPerks"]) {
      if (typeof item === "string" && item.length > 0) perks.push(item);
    }
  }
  const squads = hydrateSquads(raw["squads"], defaults.squads);
  const activeSquadIndex = lenientInt(
    raw,
    "activeSquadIndex",
    defaults.activeSquadIndex,
    0,
    Math.max(0, squads.length - 1),
  );
  const nextBossRaw = raw["nextEndlessBossAtShipCount"];
  const nextEndlessBossAtShipCount =
    isFiniteNumber(nextBossRaw) && nextBossRaw >= 1
      ? Math.trunc(nextBossRaw)
      : defaults.nextEndlessBossAtShipCount;
  return {
    okr: hydrateOkrState(raw["okr"]),
    postmortemDraft: hydratePostmortemDraft(raw["postmortemDraft"]),
    pickedPostmortemPerks: perks,
    activeSquadIndex,
    squads,
    endlessBossIndex: lenientInt(raw, "endlessBossIndex", defaults.endlessBossIndex, 0),
    nextEndlessBossAtShipCount,
  };
}
