import type { ActNumber } from "../../domain-types";
import type { ModelTierRole } from "../schemas";
import {
  getTierRoleProfile,
  getTierRoleProfileByModelId,
  TIER_ROLE_PROFILE_LIST,
  TIER_ROLE_PROFILES,
} from "./tier-profiles";
import type { TierRoleProfile } from "./tier-profiles";

export {
  getTierRoleProfile,
  getTierRoleProfileByModelId,
  TIER_ROLE_PROFILE_LIST,
  TIER_ROLE_PROFILES,
};
export type { TierRoleProfile };

/** Canonical Era 2 / Era 3 agent organization seat roles (V9). */
export type AgentRoleId = "coder" | "reviewer" | "fixer" | "planner" | "release";

/** Static definition for an assignable agent organization role. */
export interface AgentRoleDef {
  readonly id: AgentRoleId;
  readonly name: string;
  readonly shortLabel: string;
  readonly unlockAct: ActNumber;
  readonly summary: string;
  readonly tokenShareWeight: number;
}

/** Default seat layout slot unlocked in Era 2 (2 seats) and Era 3 (8 seats). */
export interface OrgSeatBlueprintDef {
  readonly seatIndex: number;
  readonly unlockAct: 2 | 3;
  readonly defaultRole: AgentRoleId;
  readonly defaultTier: ModelTierRole;
  readonly label: string;
}

/** Canonical definitions for all 5 V9 agent organization roles. */
export const AGENT_ROLES = {
  coder: {
    id: "coder",
    name: "Coder",
    shortLabel: "CODE",
    unlockAct: 2,
    summary: "Streams ticket diffs and queues hunks for review.",
    tokenShareWeight: 1.2,
  },
  reviewer: {
    id: "reviewer",
    name: "Reviewer",
    shortLabel: "REV",
    unlockAct: 2,
    summary: "Inspects incoming hunks with tier-based catch accuracy and escalates uncertainty.",
    tokenShareWeight: 1.0,
  },
  fixer: {
    id: "fixer",
    name: "Fixer",
    shortLabel: "FIX",
    unlockAct: 3,
    summary: "Auto-triages routine incidents; escalates critical pages to you.",
    tokenShareWeight: 0.9,
  },
  planner: {
    id: "planner",
    name: "Planner",
    shortLabel: "PLAN",
    unlockAct: 3,
    summary: "Fans out parallel tickets and coordinates multi-agent lanes.",
    tokenShareWeight: 1.1,
  },
  release: {
    id: "release",
    name: "Release",
    shortLabel: "REL",
    unlockAct: 3,
    summary: "Shepherds merge queues, canary rollouts, and safe rollbacks.",
    tokenShareWeight: 0.8,
  },
} as const satisfies Readonly<Record<AgentRoleId, AgentRoleDef>>;

/** Ordered list of all 5 agent roles. */
export const AGENT_ROLE_LIST: readonly AgentRoleDef[] = Object.values(AGENT_ROLES);

/** Era 2 (2 seats) and Era 3 (8 seats) Org Map seat blueprints. */
export const ORG_SEAT_BLUEPRINTS: readonly OrgSeatBlueprintDef[] = [
  {
    seatIndex: 0,
    unlockAct: 2,
    defaultRole: "coder",
    defaultTier: "workhorse",
    label: "Lead Coder",
  },
  {
    seatIndex: 1,
    unlockAct: 2,
    defaultRole: "reviewer",
    defaultTier: "fast",
    label: "First Reviewer",
  },
  {
    seatIndex: 2,
    unlockAct: 3,
    defaultRole: "coder",
    defaultTier: "workhorse",
    label: "Feature Coder",
  },
  {
    seatIndex: 3,
    unlockAct: 3,
    defaultRole: "reviewer",
    defaultTier: "heavy",
    label: "Second Key",
  },
  {
    seatIndex: 4,
    unlockAct: 3,
    defaultRole: "fixer",
    defaultTier: "workhorse",
    label: "On-Call Fixer",
  },
  {
    seatIndex: 5,
    unlockAct: 3,
    defaultRole: "planner",
    defaultTier: "flagship",
    label: "Sprint Planner",
  },
  {
    seatIndex: 6,
    unlockAct: 3,
    defaultRole: "release",
    defaultTier: "fast",
    label: "Release Captain",
  },
  {
    seatIndex: 7,
    unlockAct: 3,
    defaultRole: "coder",
    defaultTier: "flagship",
    label: "Swarm Coder",
  },
] as const;

/** Returns the static definition for an agent org role. */
export function getAgentRoleDef(role: AgentRoleId): AgentRoleDef {
  return AGENT_ROLES[role];
}
