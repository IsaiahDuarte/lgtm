import { ratio } from "../../units";
import type { Ratio } from "../../units";
import type { HunkTag, TicketRiskClass } from "../schemas";

export type { TicketRiskClass };

/** Per-hunk deterministic risk classification used by collapsible review and routing (V9). */
export type HunkRiskTag = "boilerplate" | "logic" | "risky";

/** Era 3 / Endless ticket routing playbook identifiers (V9). */
export type PlaybookId = "ship_it" | "two_key" | "fan_out" | "gatekeeper";

/** Static definition for a routing playbook governing review, speed, and escalation rules. */
export interface PlaybookDef {
  readonly id: PlaybookId;
  readonly name: string;
  readonly shortTag: string;
  readonly description: string;
  readonly speedMult: number;
  readonly tokenCostMult: number;
  readonly requiredReviewers: number;
  readonly escalatesRiskyToPlayer: boolean;
  readonly escalatesOnDisagreement: boolean;
  readonly escalatesBelowConfidence: Ratio;
  readonly parallelFanOutBonus: number;
  readonly techDebtDeltaPerHunk: Ratio;
  readonly mergeConflictChanceBonus: Ratio;
}

/** Static definition for one of the 4 ticket risk classes and its default routing policy. */
export interface TicketRiskClassDef {
  readonly id: TicketRiskClass;
  readonly label: string;
  readonly description: string;
  readonly defaultPlaybook: PlaybookId;
  readonly riskyHunkWeight: Ratio;
  readonly rewardMult: number;
  readonly matchTags: readonly HunkTag[];
}

/** Canonical definitions for all 4 Era 3 / Endless routing playbooks. */
export const PLAYBOOKS = {
  ship_it: {
    id: "ship_it",
    name: "Ship It",
    shortTag: "FAST",
    description: "Skip agent review for pure speed; low token cost, higher escape and debt risk.",
    speedMult: 1.35,
    tokenCostMult: 0.75,
    requiredReviewers: 0,
    escalatesRiskyToPlayer: false,
    escalatesOnDisagreement: false,
    escalatesBelowConfidence: ratio(0),
    parallelFanOutBonus: 0,
    techDebtDeltaPerHunk: ratio(0.004),
    mergeConflictChanceBonus: ratio(0),
  },
  two_key: {
    id: "two_key",
    name: "Two-Key",
    shortTag: "2-KEY",
    description: "Two reviewer seats must agree before merge; disagreements escalate to you.",
    speedMult: 0.9,
    tokenCostMult: 1.35,
    requiredReviewers: 2,
    escalatesRiskyToPlayer: false,
    escalatesOnDisagreement: true,
    escalatesBelowConfidence: ratio(0.65),
    parallelFanOutBonus: 0,
    techDebtDeltaPerHunk: ratio(0),
    mergeConflictChanceBonus: ratio(0),
  },
  fan_out: {
    id: "fan_out",
    name: "Fan-Out",
    shortTag: "FAN",
    description:
      "Parallelize coders across lanes for burst throughput; raises merge-conflict escalations.",
    speedMult: 1.25,
    tokenCostMult: 1.4,
    requiredReviewers: 1,
    escalatesRiskyToPlayer: false,
    escalatesOnDisagreement: true,
    escalatesBelowConfidence: ratio(0.55),
    parallelFanOutBonus: 2,
    techDebtDeltaPerHunk: ratio(0.001),
    mergeConflictChanceBonus: ratio(0.08),
  },
  gatekeeper: {
    id: "gatekeeper",
    name: "Gatekeeper",
    shortTag: "GATE",
    description:
      "Strict single-reviewer screen that escalates every risky or low-confidence diff to you.",
    speedMult: 0.85,
    tokenCostMult: 1.15,
    requiredReviewers: 1,
    escalatesRiskyToPlayer: true,
    escalatesOnDisagreement: true,
    escalatesBelowConfidence: ratio(0.8),
    parallelFanOutBonus: 0,
    techDebtDeltaPerHunk: ratio(0),
    mergeConflictChanceBonus: ratio(0),
  },
} as const satisfies Readonly<Record<PlaybookId, PlaybookDef>>;

/** Ordered list of all 4 routing playbooks. */
export const PLAYBOOK_LIST: readonly PlaybookDef[] = Object.values(PLAYBOOKS);

/** Canonical definitions for all 4 ticket risk classes and their default playbooks. */
export const TICKET_RISK_CLASSES = {
  boilerplate: {
    id: "boilerplate",
    label: "Boilerplate",
    description: "Config tweaks, copy edits, and dependency bumps safe for high-velocity shipping.",
    defaultPlaybook: "ship_it",
    riskyHunkWeight: ratio(0.1),
    rewardMult: 1.0,
    matchTags: ["config", "ui"],
  },
  feature: {
    id: "feature",
    label: "Feature",
    description: "Standard user-facing functionality and API endpoints built in parallel.",
    defaultPlaybook: "fan_out",
    riskyHunkWeight: ratio(0.35),
    rewardMult: 1.2,
    matchTags: ["ui", "api", "test"],
  },
  risky: {
    id: "risky",
    label: "Risky",
    description:
      "Auth, billing, secrets, and core permissions where misses trigger severe outages.",
    defaultPlaybook: "gatekeeper",
    riskyHunkWeight: ratio(0.75),
    rewardMult: 1.5,
    matchTags: ["api", "schema"],
  },
  migration: {
    id: "migration",
    label: "Migration",
    description: "Schema rewrites and state transitions requiring two-key verification.",
    defaultPlaybook: "two_key",
    riskyHunkWeight: ratio(0.65),
    rewardMult: 1.65,
    matchTags: ["schema", "config", "test"],
  },
} as const satisfies Readonly<Record<TicketRiskClass, TicketRiskClassDef>>;

/** Ordered list of all 4 ticket risk classes. */
export const TICKET_RISK_CLASS_LIST: readonly TicketRiskClassDef[] =
  Object.values(TICKET_RISK_CLASSES);

/** Default playbook assigned to each ticket risk class when Era 3 routing unlocks. */
export const DEFAULT_PLAYBOOK_BY_RISK: Readonly<Record<TicketRiskClass, PlaybookId>> = {
  boilerplate: TICKET_RISK_CLASSES.boilerplate.defaultPlaybook,
  feature: TICKET_RISK_CLASSES.feature.defaultPlaybook,
  risky: TICKET_RISK_CLASSES.risky.defaultPlaybook,
  migration: TICKET_RISK_CLASSES.migration.defaultPlaybook,
};

/** Returns the PlaybookDef for a given PlaybookId. */
export function getPlaybookDef(id: PlaybookId): PlaybookDef {
  return PLAYBOOKS[id];
}

/** Returns the TicketRiskClassDef for a given TicketRiskClass. */
export function getTicketRiskClassDef(riskClass: TicketRiskClass): TicketRiskClassDef {
  return TICKET_RISK_CLASSES[riskClass];
}
