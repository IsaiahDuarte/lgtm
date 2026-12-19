import type {
  ActNumber,
  BugSeverity,
  BugType,
  CareerLevel,
  ChallengeKind,
  CodeLineKind,
  UpgradeCategory,
} from "../domain-types";
import type { IncidentTier } from "../events";
import type { CharacterId, SquawkChannelId, SquawkDmDecisionKind } from "../squawk-types";
import type { Arr, Dollars, HunkCount, Ratio, Seconds, Tokens, Users } from "../units";

export type TicketCommitPrefix = "feat" | "fix" | "chore" | "refactor";
export type HunkTag = "ui" | "api" | "test" | "schema" | "config";
export type TicketRiskClass = "boilerplate" | "feature" | "risky" | "migration";
export type BugCategory = "mechanical" | "semantic";

/** Domain vocabulary slots interpolated into `{{slot}}` placeholders in hunk templates. */
export interface TicketDomainSlots {
  readonly entity: string;
  readonly entityType: string;
  readonly entityPlural: string;
  readonly field: string;
  readonly route: string;
  readonly component: string;
  readonly fnName: string;
}

/** Static backlog ticket definition (named story tickets and generated filler templates). */
export interface TicketDef {
  readonly id: string;
  readonly number: number;
  readonly act: ActNumber;
  readonly title: string;
  readonly commitPrefix: TicketCommitPrefix;
  readonly commitSubject: string;
  readonly tags: readonly HunkTag[];
  readonly domainSlots: TicketDomainSlots;
  readonly hunksRequired: HunkCount;
  readonly baseUsersReward: Users;
  readonly baseArrReward: Arr;
  readonly previewFeatureKey: string;
  readonly isFiller: boolean;
  readonly isBugTicket?: boolean;
  readonly storyBeatId?: string;
  readonly riskClass?: TicketRiskClass;
}

/** Single line inside a hunk template; `text` may contain `{{slot}}` placeholders. */
export interface HunkTemplateLine {
  readonly kind: CodeLineKind;
  readonly text: string;
}

/** Diff summary override for `agent_wandered` hunks touching an unrelated file. */
export interface HunkDiffStatOverride {
  readonly added: number;
  readonly removed: number;
}

/** Bug injection replacing `cleanLines[lineIndex]` with a buggy twin and Eagle Eye tell. */
export interface HunkBugVariant {
  readonly bugType: BugType;
  readonly lineIndex: number;
  readonly buggyText: string;
  readonly buggyKind?: CodeLineKind;
  readonly tell: string;
  readonly filePathOverride?: string;
  readonly diffStatOverride?: HunkDiffStatOverride;
}

/** Realistic TypeScript diff template rendered into editor hunks (3–10 lines). */
export interface HunkTemplateDef {
  readonly id: string;
  readonly filePathTemplate: string;
  readonly act: ActNumber;
  readonly tags: readonly HunkTag[];
  readonly cleanLines: readonly HunkTemplateLine[];
  readonly bugVariants: readonly HunkBugVariant[];
}

/** Practice upgrade IDs that can intercept specific bug categories pre-merge. */
export type PracticeCatcherId = "linter" | "type_check" | "secret_scanner" | "coverage_gate";

/** Discriminated rule describing how CI tests interact with a bug category. */
export type BugCiCatch =
  | { readonly mode: "always" }
  | { readonly mode: "coverage" }
  | { readonly mode: "sometimes"; readonly chance: Ratio }
  | { readonly mode: "never" };
/** Discriminated outcome when a bug escapes CI, review, and practices. */
export type BugEscapeOutcome =
  | { readonly kind: "latent_incident" }
  | { readonly kind: "coverage_debt" }
  | { readonly kind: "bug_ticket" }
  | { readonly kind: "threshold_incident"; readonly minUsers: Users }
  | { readonly kind: "never_ships" };

/** Canonical defense matrix and incident telemetry for a bug category (spec-v1.md §2). */
export interface BugTypeDef {
  readonly bugType: BugType;
  readonly category: BugCategory;
  readonly teachThreshold: 3 | 5;
  readonly teachRuleId: string;
  readonly severity: BugSeverity;
  readonly ciCatch: BugCiCatch;
  readonly ciSkillCatchEffect?: UpgradeEffectKind;
  readonly requiresSeniorReview: boolean;
  readonly practiceCatchers: readonly PracticeCatcherId[];
  readonly escape: BugEscapeOutcome;
  readonly dropsCoverageOnEscape: Ratio;
  readonly errorCode: string;
  readonly incidentSummary: string;
  readonly incidentLogLines: readonly string[];
}

/** Architectural tier role and signature quirk of an AI coding model (V7 §1.1). */
export type ModelTierRole = "starter" | "fast" | "workhorse" | "heavy" | "flagship";
export type ModelQuirk = "none" | "sycophant" | "wanders" | "overthinks" | "conflicts";

/** Static definition for a selectable AI coding model tier. */
export interface ModelDef {
  readonly id: string;
  readonly tier: ModelTierRole;
  readonly act: ActNumber;
  readonly linesPerHunk: number;
  readonly beatSec: Seconds;
  readonly streamDurationSec: Seconds;
  readonly weight: number;
  readonly tokenCost: Tokens;
  readonly bugChance: Ratio;
  readonly unlockCostDollars: Dollars;
  readonly unlockAfterTickets: number;
  readonly quirk: ModelQuirk;
  readonly quirkTag: string;
  readonly storyBeatId?: string;
}

/** Closed union of numeric and capability effects applied by Act 1 upgrades. */
export type UpgradeEffectKind =
  | "unlock_model"
  | "lines_per_hunk"
  | "hunks_per_prompt"
  | "token_cap"
  | "token_refill_pct"
  | "token_cost_reduction"
  | "stream_speed_pct"
  | "bug_rate_reduction"
  | "review_speed_pct"
  | "skim_accuracy"
  | "auto_scan_chance"
  | "eagle_eye_xp_mult"
  | "bug_sense"
  | "ci_coverage"
  | "ci_flaky_retry"
  | "ci_catches_stubs"
  | "server_capacity"
  | "auto_commit"
  | "prompt_latch"
  | "pair_agent_lite"
  | "enable_ci"
  | "auto_merge"
  | "auto_deploy"
  | "practice_linter"
  | "practice_typecheck"
  | "practice_secret_scanner"
  | "practice_coverage_gate"
  | "postmortem_lessons_mult"
  | "flow_fill_pct"
  | "flow_duration_sec"
  | "dnd_banner_cooldown";

/** Logical grouping branch for upgrade presentation and tree gating. */
export type UpgradeBranch =
  "prompting" | "reviewing" | "testing" | "models" | "tokens" | "pipeline" | "infra" | "safety";

/** Currency spent to purchase levels of an upgrade. */
export type UpgradeCurrency = "dollars" | "xp" | "lessons";

/** Numeric and structural definition for a Tool, Skill, or Practice upgrade. */
export interface UpgradeDef {
  readonly id: string;
  readonly category: UpgradeCategory;
  readonly branch?: UpgradeBranch;
  readonly act: ActNumber;
  readonly currency: UpgradeCurrency;
  readonly maxLevel: number;
  readonly baseCost: number;
  readonly costGrowth: number;
  readonly changesPlay: boolean;
  readonly requiredCareerLevel: CareerLevel;
  readonly unlockAfterTickets?: number;
  readonly prerequisiteId?: string;
  readonly unlocksModelId?: string;
  readonly effectKind: UpgradeEffectKind;
  readonly effectPerLevel: number;
}

/** Creative copy for an upgrade card (name <= 2 words, effectText <= 6 words). */
export interface UpgradeCopyDef {
  readonly name: string;
  readonly effectText: string;
  readonly flavorLine: string;
}

/** Discriminated union of conditions that trigger early pacing milestones. */
export type MilestoneCondition =
  | { readonly kind: "tickets_shipped"; readonly count: number }
  | { readonly kind: "commits_landed"; readonly count: number }
  | { readonly kind: "hunks_accepted"; readonly count: number }
  | { readonly kind: "bugs_caught_review"; readonly count: number }
  | { readonly kind: "bugs_caught_ci"; readonly count: number }
  | { readonly kind: "incidents_survived"; readonly count: number }
  | { readonly kind: "prs_merged"; readonly count: number }
  | { readonly kind: "upgrades_bought"; readonly count: number }
  | { readonly kind: "model_unlocked"; readonly modelId: string }
  | { readonly kind: "flow_triggered"; readonly count: number }
  | { readonly kind: "golden_prompt_tapped"; readonly count: number }
  | { readonly kind: "users_reached"; readonly count: Users };

/** Numeric milestone trigger and cash reward definition. */
export interface MilestoneDef {
  readonly id: string;
  readonly act: ActNumber;
  readonly condition: MilestoneCondition;
  readonly rewardDollars: Dollars;
}

/** Creative copy displayed in milestone toasts. */
export interface MilestoneCopyDef {
  readonly title: string;
  readonly toastText: string;
}

/** One-tap coworker DM decision metadata attached to a Squawk dialogue line. */
export interface SquawkLineDecision {
  readonly kind: SquawkDmDecisionKind;
  readonly acceptLabel: string;
  readonly declineLabel: string;
}

/** Discriminated state-driven trigger that emits Squawk messages and optional push banners. */
export type SquawkTrigger =
  | { readonly kind: "game_start" }
  | { readonly kind: "first_ship" }
  | { readonly kind: "first_bug_caught" }
  | { readonly kind: "first_pr_bounced" }
  | { readonly kind: "model_drop"; readonly modelId: string }
  | { readonly kind: "incident_start"; readonly scripted: boolean; readonly bugType?: BugType }
  | { readonly kind: "incident_resolved"; readonly tier?: IncidentTier }
  | { readonly kind: "milestone"; readonly milestoneId?: string }
  | { readonly kind: "deploy_clean" }
  | { readonly kind: "deploy_buggy"; readonly bugType?: BugType }
  | { readonly kind: "rate_limited" }
  | { readonly kind: "flow_activated" }
  | { readonly kind: "golden_prompt_dm" }
  | { readonly kind: "perf_review_act1" }
  | { readonly kind: "ambient_banter" }
  | { readonly kind: "dm_decision"; readonly decisionKind: SquawkDmDecisionKind }
  | { readonly kind: "challenge_completed"; readonly challengeKind?: ChallengeKind }
  | { readonly kind: "challenge_failed"; readonly challengeKind?: ChallengeKind };

/** Single authored Squawk dialogue line with optional Uncensored variant, vars, and beat ordering. */
export interface SquawkLineDef {
  readonly id: string;
  readonly act: ActNumber;
  readonly channelId: SquawkChannelId;
  readonly sender: CharacterId;
  readonly maskedText: string;
  readonly uncensoredText?: string;
  readonly vars?: readonly string[];
  readonly isBannerWorthy: boolean;
  readonly priority: "normal" | "urgent";
  readonly trigger: SquawkTrigger;
  readonly decision?: SquawkLineDecision;
  readonly beatId?: string;
  readonly order?: number;
  readonly reactions?: Readonly<Record<string, number>>;
}

/** Presentation metadata for a Squawk cast member or bot. */
export interface CharacterDef {
  readonly displayName: string;
  readonly role: string;
  readonly defaultStatusEmoji?: string;
}

/** Fair skill-read Swarm merge conflict template with spec hint and surrounding context lines. */
export interface MergeConflictTemplateDef {
  readonly id: string;
  readonly filePath: string;
  readonly hint: string;
  readonly contextBefore: readonly string[];
  readonly contextAfter: readonly string[];
  readonly cleanSnippet: string;
  readonly buggySnippet: string;
}
