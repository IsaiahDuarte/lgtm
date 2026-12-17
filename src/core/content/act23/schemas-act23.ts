import type {
  ActNumber,
  BugType,
  CareerLevel,
  ToggleFeatureKey,
  UpgradeCategory,
} from "../../domain-types";
import type { IncidentTier } from "../../events";
import type {
  CharacterId,
  CharacterStatus,
  SquawkChannelId,
  SquawkDmDecisionKind,
} from "../../squawk-types";
import type { Arr, Dollars, Lessons, Seconds, Users, Xp } from "../../units";
import type {
  SquawkLineDecision,
  SquawkTrigger,
  UpgradeBranch,
  UpgradeCurrency,
  UpgradeEffectKind,
} from "../schemas";

/** Logical grouping branch covering Act 1 branches plus Mid/Senior Skill Tree branches. */
export type Act23UpgradeBranch = UpgradeBranch | "ops" | "delegation" | "product";

/** Additive upgrade effect kinds introduced in Acts 2 and 3 (spec-v1.md §4). */
export type Act23UpgradeEffectKind =
  | UpgradeEffectKind
  | "merge_queue_slots"
  | "unlock_toggle"
  | "cloud_autoscale_pct"
  | "flow_auto_trigger"
  | "incident_mttr_pct"
  | "page_warning_sec"
  | "auto_rollback"
  | "runbook_triage_assist"
  | "swarm_lanes"
  | "review_bot_catch_pct"
  | "mentor_theo_xp_rate"
  | "senior_perf_review"
  | "arr_per_user_pct"
  | "growth_per_feature_pct"
  | "churn_resistance_pct"
  | "practice_staging_env"
  | "practice_feature_flags"
  | "practice_canary_deploys"
  | "practice_oncall_bot";

/** Numeric and structural definition for an Act 2 or Act 3 Tool, Skill, or Practice upgrade. */
export interface Act23UpgradeDef {
  readonly id: string;
  readonly category: UpgradeCategory;
  readonly branch: Act23UpgradeBranch;
  readonly act: 2 | 3;
  readonly currency: UpgradeCurrency;
  readonly maxLevel: number;
  readonly baseCost: number;
  readonly costGrowth: number;
  readonly changesPlay: boolean;
  readonly requiredCareerLevel: Exclude<CareerLevel, "junior">;
  readonly prerequisiteId?: string;
  readonly unlocksModelId?: string;
  readonly unlocksToggleKey?: ToggleFeatureKey;
  readonly effectKind: Act23UpgradeEffectKind;
  readonly effectPerLevel: number;
}

/** Model-specific runtime capability flags for Act 2-3 Quill tiers. */
export interface Act23ModelCapabilityDef {
  readonly autoPrompts: boolean;
  readonly baseSwarmLanes: number;
  readonly maxSwarmLanes: number;
  readonly showsThinkingBubble: boolean;
  readonly overthinkStallSec: Seconds;
}

/** Funny inner-monologue line shown when tapping Quill 3 Reasoning's "Thinking..." bubble. */
export interface QuillMonologueDef {
  readonly id: string;
  readonly text: string;
  readonly stallSec: Seconds;
}

/** Presentation grouping for the V1 achievement shelf. */
export type AchievementCategory = "shipping" | "review" | "chaos" | "career" | "story";

/** Canonical identifier for the two V1 story endings (spec-v1.md §6). */
export type GameEndingId = "ending_lgtm_chaos" | "ending_review_true";

/** Discriminated trigger condition for unlocking a V1 achievement (spec-v1.md §11). */
export type AchievementCondition =
  | { readonly kind: "tickets_shipped"; readonly count: number }
  | { readonly kind: "buggy_pr_shipped_unreviewed"; readonly count: number }
  | { readonly kind: "hunks_lgtmed"; readonly count: number }
  | { readonly kind: "lgtm_streak"; readonly count: number }
  | { readonly kind: "bugs_caught_review"; readonly count: number }
  | { readonly kind: "eagle_eye_streak"; readonly count: number }
  | { readonly kind: "zero_bug_sprint"; readonly ticketsInRow: number }
  | { readonly kind: "incidents_survived"; readonly count: number }
  | { readonly kind: "incident_tier_achieved"; readonly tier: IncidentTier }
  | { readonly kind: "friday_deploys_shipped"; readonly count: number }
  | { readonly kind: "yolo_hunks_accepted"; readonly count: number }
  | { readonly kind: "rm_rf_survived"; readonly count: number }
  | { readonly kind: "leaked_key_rotated"; readonly count: number }
  | { readonly kind: "merge_conflicts_resolved"; readonly count: number }
  | { readonly kind: "all_models_unlocked" }
  | { readonly kind: "all_practices_unlocked" }
  | { readonly kind: "all_bosses_defeated" }
  | { readonly kind: "swarm_max_lanes_active"; readonly lanes: number }
  | { readonly kind: "job_hop_completed"; readonly count: number }
  | { readonly kind: "flow_triggered"; readonly count: number }
  | { readonly kind: "golden_prompt_tapped"; readonly count: number }
  | { readonly kind: "offline_catchup_claimed"; readonly count: number }
  | { readonly kind: "cat_walked_keyboard"; readonly count: number }
  | { readonly kind: "lifetime_arr_reached"; readonly amount: Arr }
  | { readonly kind: "users_reached"; readonly count: Users }
  | { readonly kind: "the_pr_opened" }
  | { readonly kind: "ending_reached"; readonly endingId: GameEndingId }
  | { readonly kind: "both_endings_reached" };

/** Typed V1 achievement definition with condition, title, and humorous description. */
export interface AchievementDef {
  readonly id: string;
  readonly act: ActNumber;
  readonly category: AchievementCategory;
  readonly title: string;
  readonly description: string;
  readonly isSecret: boolean;
  readonly condition: AchievementCondition;
}

/** Minigame archetype driven by each Act boss climax event (spec-v1.md §5). */
export type BossMinigameKind =
  | "live_demo_sprint"
  | "merge_conflict_gauntlet"
  | "audit_secret_hunt"
  | "multi_stage_sev1"
  | "launch_day_traffic"
  | "the_pr_finale";

/**
 * Measured player-power signal used to scale boss targets (spec-v1.md §5, Haul 9ef2cf4 lesson).
 * Boss targets must follow sustained measured output, never assuming manual burst uptime.
 */
export type BossPowerBasis =
  | "measured_hunks_per_sec"
  | "measured_review_rate"
  | "measured_server_capacity"
  | "measured_mttr_sec";

/** Dynamic difficulty contract tying an Act boss's target to measured player power. */
export interface BossPowerScaling {
  readonly basis: BossPowerBasis;
  readonly targetMultiplier: number;
  readonly minTarget: number;
  readonly maxTarget: number;
  readonly excludeManualBursts: true;
  readonly rationale: string;
}

/** Climax Act boss event definition (2 per act across Acts 1-3, spec-v1.md §5). */
export interface BossEventDef {
  readonly id: string;
  readonly act: ActNumber;
  readonly positionInAct: "mid" | "climax";
  readonly triggerTicketId: string;
  readonly storyBeatId: string;
  readonly name: string;
  readonly subtitle: string;
  readonly durationSec: Seconds;
  readonly minigameKind: BossMinigameKind;
  readonly stages: number;
  readonly powerScaling: BossPowerScaling;
  readonly rewardIncomeSeconds: Seconds;
  readonly rewardXp: Xp;
  readonly rewardLessons: Lessons;
  readonly guaranteedCollectibleId: string;
  readonly warningLineId: string;
}

/** Discriminated mechanical effect granted by a pick-1-of-3 Act 2 -> 3 job-hop perk. */
export type JobHopPerkEffect =
  | { readonly kind: "starting_dollars"; readonly amount: Dollars }
  | { readonly kind: "starting_upgrade"; readonly upgradeId: string }
  | { readonly kind: "starting_model"; readonly modelId: string };

/** Pick-1-of-3 offer perk granted when job-hopping from Bluefin to Sprout (spec-v1.md §7). */
export interface JobHopPerkDef {
  readonly id: string;
  readonly name: string;
  readonly summary: string;
  readonly flavorLine: string;
  readonly effect: JobHopPerkEffect;
}

/** Finale choice taken on "The PR (10,482 files changed)" (spec-v1.md §6). */
export type EndingChoiceKind = "lgtm_blind" | "review_gauntlet";

/** Story ending definition including epilogue beat references and V2 hook (spec-v1.md §6). */
export interface EndingDef {
  readonly id: GameEndingId;
  readonly choiceKind: EndingChoiceKind;
  readonly title: string;
  readonly tagline: string;
  readonly summary: string;
  readonly epilogueLineIds: readonly string[];
  readonly unlocksEndless: true;
  readonly unlocksNewGamePlus: true;
  readonly v2HookLineId: string;
}

/** Optional Squawk roster presence mutation applied when a story line fires (e.g. layoffs). */
export interface SquawkRosterEffect {
  readonly target: CharacterId;
  readonly status: CharacterStatus;
}

/** State-driven Squawk triggers spanning Acts 2-3, bosses, endings, and offline catch-up. */
export type Act23SquawkTrigger =
  | SquawkTrigger
  | { readonly kind: "act_start"; readonly act: 2 | 3 }
  | { readonly kind: "ai_first_initiative" }
  | { readonly kind: "layoffs_event" }
  | { readonly kind: "oncall_3am" }
  | { readonly kind: "priya_quits" }
  | { readonly kind: "job_hop_offer" }
  | { readonly kind: "job_hop_accepted"; readonly perkId?: string }
  | { readonly kind: "theo_vibe_coding" }
  | { readonly kind: "yolo_enabled" }
  | { readonly kind: "rm_rf_event" }
  | { readonly kind: "friday_deploy" }
  | { readonly kind: "model_outage" }
  | { readonly kind: "merge_conflict" }
  | { readonly kind: "boss_start"; readonly bossId: string }
  | { readonly kind: "boss_victory"; readonly bossId: string }
  | { readonly kind: "the_pr_opened" }
  | { readonly kind: "ending_beat"; readonly endingId: GameEndingId }
  | { readonly kind: "v2_hook" }
  | {
      readonly kind: "offline_catchup";
      readonly variant: "clean" | "bot_handled" | "unhandled_incidents";
    };

/** Authored Act 2-3 (plus Act 1 boss) Squawk dialogue line with optional grawlix twin and vars. */
export interface Act23SquawkLineDef {
  readonly id: string;
  readonly act: ActNumber;
  readonly channelId: SquawkChannelId;
  readonly sender: CharacterId;
  readonly maskedText: string;
  readonly uncensoredText?: string;
  readonly vars?: readonly string[];
  readonly isBannerWorthy: boolean;
  readonly priority: "normal" | "urgent";
  readonly trigger: Act23SquawkTrigger;
  readonly decision?: SquawkLineDecision;
  readonly beatId?: string;
  readonly order?: number;
  readonly reactions?: Readonly<Record<string, number>>;
  readonly rosterEffects?: readonly SquawkRosterEffect[];
  readonly bugTypeHint?: BugType;
  readonly dmKindHint?: SquawkDmDecisionKind;
}
