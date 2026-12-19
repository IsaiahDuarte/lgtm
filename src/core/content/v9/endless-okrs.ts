import { lessons, seconds, xp } from "../../units";
import type { Lessons, Seconds, Xp } from "../../units";
import type { PlaybookId } from "./playbooks";

/** Quarterly Endless OKR mutator identifiers issued by Dana (V9). */
export type EndlessOkrId =
  | "okr_zero_sev1"
  | "okr_ai_adoption_100"
  | "okr_migration_quarter"
  | "okr_token_diet"
  | "okr_ship_frenzy";

/** Evaluation metric used to grade an Endless quarter's OKR target. */
export type EndlessOkrMetricKind =
  | "max_incidents"
  | "min_auto_share"
  | "min_migrations"
  | "max_tokens_per_ticket"
  | "min_tickets_shipped";

/** Gameplay modifier bundle active for the duration of an Endless quarter. */
export interface EndlessOkrModifiers {
  readonly tokenRefillMult: number;
  readonly bugChanceMult: number;
  readonly rewardMult: number;
  readonly migrationWeightMult: number;
  readonly incidentHazardMult: number;
}

/** Quarterly OKR mutator definition from Dana encouraging active routing shifts (V9). */
export interface EndlessOkrMutatorDef {
  readonly id: EndlessOkrId;
  readonly title: string;
  readonly danaPitch: string;
  readonly goalSummary: string;
  readonly durationSec: Seconds;
  readonly recommendedPlaybook: PlaybookId;
  readonly metricKind: EndlessOkrMetricKind;
  readonly targetValue: number;
  readonly modifiers: EndlessOkrModifiers;
  readonly payoutIncomeSec: Seconds;
  readonly payoutXp: Xp;
  readonly payoutLessons: Lessons;
}

/** Category of a 1-of-3 Postmortem draft perk unlocked after incidents or Endless quarters. */
export type PostmortemPerkCategory = "lint_rule" | "playbook_mod" | "seat_perk";

/** Mechanical effect granted by a picked Postmortem draft perk. */
export type PostmortemPerkEffectKind =
  | "unlock_random_lint"
  | "playbook_speed_pct"
  | "playbook_confidence_boost"
  | "reviewer_catch_pct"
  | "fixer_mttr_pct"
  | "seat_token_discount_pct"
  | "escalation_xp_mult"
  | "hotfix_safety_pct"
  | "fanout_conflict_reduction";

/** Single 1-of-3 Postmortem draft perk option (V9). */
export interface PostmortemDraftPerkDef {
  readonly id: string;
  readonly category: PostmortemPerkCategory;
  readonly title: string;
  readonly summary: string;
  readonly flavorLine: string;
  readonly effectKind: PostmortemPerkEffectKind;
  readonly effectValue: number;
  readonly maxStacks: number;
  readonly targetPlaybook?: PlaybookId;
}

/** Five rotating Quarterly OKR mutators from Dana for Endless Org gameplay (V9). */
export const ENDLESS_OKRS = [
  {
    id: "okr_zero_sev1",
    title: "Zero Sev-1s",
    danaPitch: "Dana: 'Enterprise renewal is this quarter. Keep prod spotless — zero Sev-1 pages.'",
    goalSummary: "Finish the quarter with 0 production incidents.",
    durationSec: seconds(180),
    recommendedPlaybook: "gatekeeper",
    metricKind: "max_incidents",
    targetValue: 0,
    modifiers: {
      tokenRefillMult: 1.0,
      bugChanceMult: 1.1,
      rewardMult: 1.35,
      migrationWeightMult: 1.0,
      incidentHazardMult: 1.2,
    },
    payoutIncomeSec: seconds(90),
    payoutXp: xp(450),
    payoutLessons: lessons(6),
  },
  {
    id: "okr_ai_adoption_100",
    title: "AI Adoption 100%",
    danaPitch: "Dana: 'The board wants 100% agent-authored PRs. Put every Teraflop seat to work.'",
    goalSummary: "Let agent seats handle >= 85% of accepted hunks this quarter.",
    durationSec: seconds(180),
    recommendedPlaybook: "fan_out",
    metricKind: "min_auto_share",
    targetValue: 0.85,
    modifiers: {
      tokenRefillMult: 1.25,
      bugChanceMult: 1.05,
      rewardMult: 1.25,
      migrationWeightMult: 1.0,
      incidentHazardMult: 1.0,
    },
    payoutIncomeSec: seconds(85),
    payoutXp: xp(420),
    payoutLessons: lessons(5),
  },
  {
    id: "okr_migration_quarter",
    title: "Migration Quarter",
    danaPitch: "Dana: 'Every team is moving to v3 storage. Double-check every schema cutover.'",
    goalSummary: "Ship 4 migration tickets cleanly before quarter close.",
    durationSec: seconds(180),
    recommendedPlaybook: "two_key",
    metricKind: "min_migrations",
    targetValue: 4,
    modifiers: {
      tokenRefillMult: 1.0,
      bugChanceMult: 1.0,
      rewardMult: 1.45,
      migrationWeightMult: 2.5,
      incidentHazardMult: 1.1,
    },
    payoutIncomeSec: seconds(110),
    payoutXp: xp(520),
    payoutLessons: lessons(8),
  },
  {
    id: "okr_token_diet",
    title: "Token Diet",
    danaPitch:
      "Dana: 'Finance saw the Teraflop Labs invoice. Trim token burn without stalling ships.'",
    goalSummary: "Keep average token spend <= 18 tokens per shipped ticket.",
    durationSec: seconds(180),
    recommendedPlaybook: "ship_it",
    metricKind: "max_tokens_per_ticket",
    targetValue: 18,
    modifiers: {
      tokenRefillMult: 0.72,
      bugChanceMult: 1.0,
      rewardMult: 1.4,
      migrationWeightMult: 1.0,
      incidentHazardMult: 1.0,
    },
    payoutIncomeSec: seconds(100),
    payoutXp: xp(480),
    payoutLessons: lessons(6),
  },
  {
    id: "okr_ship_frenzy",
    title: "Ship Frenzy",
    danaPitch: "Dana: 'Launch week! Crank throughput across every squad and flood the changelog.'",
    goalSummary: "Ship 12 tickets before the quarterly bell rings.",
    durationSec: seconds(180),
    recommendedPlaybook: "ship_it",
    metricKind: "min_tickets_shipped",
    targetValue: 12,
    modifiers: {
      tokenRefillMult: 1.35,
      bugChanceMult: 1.15,
      rewardMult: 1.3,
      migrationWeightMult: 0.7,
      incidentHazardMult: 1.15,
    },
    payoutIncomeSec: seconds(95),
    payoutXp: xp(500),
    payoutLessons: lessons(7),
  },
] as const satisfies readonly EndlessOkrMutatorDef[];

/** Postmortem 1-of-3 draft pool spanning lint rules, playbook modifiers, and seat perks (V9). */
export const POSTMORTEM_DRAFT_PERKS = [
  {
    id: "pm_auto_lint_rule",
    category: "lint_rule",
    title: "Codify Incident Rule",
    summary: "Immediately unlock the next unlearned Teach-the-Bot lint rule.",
    flavorLine: "Turn today's 3 am incident into tomorrow's zero-effort lint pass.",
    effectKind: "unlock_random_lint",
    effectValue: 1,
    maxStacks: 5,
  },
  {
    id: "pm_escalation_insight",
    category: "lint_rule",
    title: "Sharp Triage Notes",
    summary: "+35% XP earned whenever you resolve an agent escalation.",
    flavorLine: "Write the reason once; every reviewer seat remembers it.",
    effectKind: "escalation_xp_mult",
    effectValue: 0.35,
    maxStacks: 4,
  },
  {
    id: "pm_hotfix_guardrails",
    category: "lint_rule",
    title: "Hotfix Guardrails",
    summary: "-25% chance a Fixer seat hotfix introduces a new bug.",
    flavorLine: "Smoke-testing the hotfix before pushing straight to prod. Revolutionary.",
    effectKind: "hotfix_safety_pct",
    effectValue: 0.25,
    maxStacks: 3,
  },
  {
    id: "pm_two_key_fasttrack",
    category: "playbook_mod",
    title: "Fast Two-Key",
    summary: "+18% throughput on tickets routed through Two-Key.",
    flavorLine: "Both reviewers read the same summary instead of arguing over tabs.",
    effectKind: "playbook_speed_pct",
    effectValue: 0.18,
    maxStacks: 4,
    targetPlaybook: "two_key",
  },
  {
    id: "pm_gatekeeper_calibration",
    category: "playbook_mod",
    title: "Calibrated Gatekeeper",
    summary: "+10% reviewer confidence on Gatekeeper diffs, trimming false escalations.",
    flavorLine: "Only wake the human when the diff actually looks suspicious.",
    effectKind: "playbook_confidence_boost",
    effectValue: 0.1,
    maxStacks: 3,
    targetPlaybook: "gatekeeper",
  },
  {
    id: "pm_fanout_locks",
    category: "playbook_mod",
    title: "File Ownership Locks",
    summary: "-35% merge-conflict chance on Fan-Out parallel tickets.",
    flavorLine: "Two Megacluster lanes finally stopped editing index.ts at the same millisecond.",
    effectKind: "fanout_conflict_reduction",
    effectValue: 0.35,
    maxStacks: 3,
    targetPlaybook: "fan_out",
  },
  {
    id: "pm_reviewer_bootcamp",
    category: "seat_perk",
    title: "Reviewer Calibration",
    summary: "+6% base catch rate across all seated Reviewer agents.",
    flavorLine: "Even Teraflop Toaster learned to glance past line 1.",
    effectKind: "reviewer_catch_pct",
    effectValue: 0.06,
    maxStacks: 5,
  },
  {
    id: "pm_fixer_playbooks",
    category: "seat_perk",
    title: "Runbook Macros",
    summary: "+20% incident auto-triage speed for Fixer seats.",
    flavorLine: "One macro pulls logs, tags the commit, and brews fresh coffee.",
    effectKind: "fixer_mttr_pct",
    effectValue: 0.2,
    maxStacks: 4,
  },
  {
    id: "pm_token_pooling",
    category: "seat_perk",
    title: "Prompt Cache Sharing",
    summary: "-12% token burn across all active Org Map seats.",
    flavorLine: "Stop re-sending the entire monorepo on every single seat tick.",
    effectKind: "seat_token_discount_pct",
    effectValue: 0.12,
    maxStacks: 4,
  },
] as const satisfies readonly PostmortemDraftPerkDef[];

const OKR_MAP: ReadonlyMap<string, EndlessOkrMutatorDef> = new Map(
  ENDLESS_OKRS.map((okr) => [okr.id, okr]),
);
const PERK_MAP: ReadonlyMap<string, PostmortemDraftPerkDef> = new Map(
  POSTMORTEM_DRAFT_PERKS.map((perk) => [perk.id, perk]),
);

/** Returns an Endless OKR mutator by ID, or undefined if unknown. */
export function getEndlessOkr(id: string): EndlessOkrMutatorDef | undefined {
  return OKR_MAP.get(id);
}

/** Returns a Postmortem 1-of-3 draft perk by ID, or undefined if unknown. */
export function getPostmortemDraftPerk(id: string): PostmortemDraftPerkDef | undefined {
  return PERK_MAP.get(id);
}
