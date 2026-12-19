import type {
  FinaleEndingChoice,
  GameEndingId,
  PerkId,
  UpgradeId,
} from "../../src/core/domain-types";
import type { BotPersonality, MetricStats, PersonalityConfig } from "./types";
import { CAREFUL_BOT_CONFIG, YOLO_BOT_CONFIG } from "./types";

/** Three unseen holdout seeds used to verify Full V1 generalization (spec-v1.md Rule Zero). */
export const HOLDOUT_SIM_SEEDS: readonly number[] = [606, 707, 808];

/** Fixed step size for the Full V1 campaign simulation (matches Act 1's 0.2s exact human-cost grid). */
export const CAMPAIGN_TICK_DT_SEC = 0.2;

/** Hard safety cap for a 3-act campaign run (6 hours simulated) to prevent infinite loops on broken knobs. */
export const MAX_CAMPAIGN_DURATION_SEC = 21_600;

/** Canonical Act 2-3 bosses required for a complete V1 campaign clear. */
export const REQUIRED_CAMPAIGN_BOSS_IDS: readonly string[] = [
  "act2_the_audit",
  "act2_3am_sev1",
  "act3_launch_day",
  "act3_the_pr",
];

/** Extra Acts 2-3 behavioral parameters layered on top of Act 1 PersonalityConfig. */
export interface CampaignPersonalityExtras {
  readonly personality: BotPersonality;
  readonly jobHopPerk: PerkId;
  readonly useYoloMode: boolean;
  readonly useFridayDeploys: boolean;
  readonly finaleChoice: FinaleEndingChoice;
  readonly expectedEndingId: GameEndingId;
  readonly mergeConflictAccuracy: number;
  readonly mergeConflictReadSec: number;
  readonly minGameChangerWeight: number;
  readonly act23UpgradeWeights: Readonly<Partial<Record<UpgradeId, number>>>;
}

/** Careful bot's Acts 2-3 preferences: stays off YOLO/Friday risk, reviews The PR for True Ending. */
export const CAREFUL_CAMPAIGN_EXTRAS: CampaignPersonalityExtras = {
  personality: "careful",
  jobHopPerk: "senior_title",
  useYoloMode: false,
  useFridayDeploys: false,
  finaleChoice: "review",
  expectedEndingId: "ending_review_true",
  mergeConflictAccuracy: 0.92,
  mergeConflictReadSec: 1.6,
  minGameChangerWeight: 25,
  act23UpgradeWeights: {
    quill_agent: 130,
    quill_3_reasoning: 132,
    quill_swarm: 138,
    extra_org_seat: 128,
    fine_tune_reviewer: 126,
    squad_unlock: 122,
    merge_queue: 112,
    cloud_autoscale: 105,
    max_plan: 92,
    enterprise_plan: 95,
    auto_flow: 88,
    yolo_mode_unlock: 12,
    friday_deploys_unlock: 12,
    perf_eye: 115,
    review_bot: 112,
    mentor_theo: 108,
    swarm_lanes: 118,
    pricing_tiers: 102,
    viral_loop: 98,
    retention_shield: 85,
    fast_mttr: 90,
    auto_scan: 86,
    runbooks: 92,
    auto_rollback: 96,
    page_warning: 72,
    staging_env: 95,
    feature_flags: 92,
    canary_deploys: 98,
    oncall_bot: 82,
  },
};

/** YOLO bot's Acts 2-3 preferences: enables YOLO + Friday Deploys, clicks blind LGTM on The PR. */
export const YOLO_CAMPAIGN_EXTRAS: CampaignPersonalityExtras = {
  personality: "yolo",
  jobHopPerk: "senior_title",
  useYoloMode: true,
  useFridayDeploys: true,
  finaleChoice: "lgtm",
  expectedEndingId: "ending_lgtm_chaos",
  mergeConflictAccuracy: 0.75,
  mergeConflictReadSec: 0.9,
  minGameChangerWeight: 25,
  act23UpgradeWeights: {
    quill_agent: 132,
    yolo_mode_unlock: 138,
    friday_deploys_unlock: 118,
    merge_queue: 122,
    cloud_autoscale: 110,
    max_plan: 105,
    enterprise_plan: 112,
    quill_3_reasoning: 135,
    quill_swarm: 142,
    extra_org_seat: 124,
    fine_tune_reviewer: 95,
    squad_unlock: 120,
    auto_flow: 115,
    swarm_lanes: 125,
    viral_loop: 110,
    pricing_tiers: 108,
    fast_mttr: 102,
    auto_scan: 30,
    runbooks: 104,
    auto_rollback: 106,
    review_bot: 96,
    mentor_theo: 94,
    retention_shield: 90,
    page_warning: 78,
    perf_eye: 55,
    canary_deploys: 105,
    feature_flags: 102,
    staging_env: 95,
    oncall_bot: 88,
  },
};

/** Merges Act 1 personality config with Act 2-3 upgrade weights without mutating Act 1 defaults. */
export function buildCampaignPersonalityConfig(
  base: PersonalityConfig,
  extras: CampaignPersonalityExtras,
): PersonalityConfig {
  return {
    ...base,
    upgradeWeights: {
      ...base.upgradeWeights,
      ...extras.act23UpgradeWeights,
    },
  };
}

/** Prebuilt merged PersonalityConfig + Extras pairs for Careful and YOLO full V1 runs. */
export const CAMPAIGN_PROFILES = {
  careful: {
    config: buildCampaignPersonalityConfig(CAREFUL_BOT_CONFIG, CAREFUL_CAMPAIGN_EXTRAS),
    extras: CAREFUL_CAMPAIGN_EXTRAS,
  },
  yolo: {
    config: buildCampaignPersonalityConfig(YOLO_BOT_CONFIG, YOLO_CAMPAIGN_EXTRAS),
    extras: YOLO_CAMPAIGN_EXTRAS,
  },
} as const;

/** Per-act telemetry slice recorded across Act 1, Act 2, and Act 3. */
export interface ActSliceMetrics {
  readonly durationSec: number;
  readonly storyTicketsShipped: number;
  readonly totalTicketsShipped: number;
  readonly buysCount: number;
  readonly maxDrySpellSec: number;
  readonly deadTimePct: number;
  readonly incidentCount: number;
}

/** Complete telemetry captured for a single Full V1 (Act 1 -> Act 2 -> Job Hop -> Act 3 -> Finale) run. */
export interface CampaignRunMetrics {
  readonly seed: number;
  readonly personality: BotPersonality;
  readonly completedCampaign: boolean;
  readonly reachedAct2: boolean;
  readonly layoffsTriggered: boolean;
  readonly jobHopped: boolean;
  readonly reachedAct3: boolean;
  readonly endingId: GameEndingId | null;
  readonly expectedEndingMatched: boolean;
  readonly defeatedBossIds: readonly string[];
  readonly allRequiredBossesDefeated: boolean;
  readonly bossFailures: number;
  readonly act1StoryCompleteSec: number | null;
  readonly act1XpAtStoryComplete: number | null;
  readonly act2StartSec: number | null;
  readonly act2DurationSec: number | null;
  readonly jobHopSec: number | null;
  readonly act3DurationSec: number | null;
  readonly totalCampaignSec: number;
  readonly act1: ActSliceMetrics;
  readonly act2: ActSliceMetrics;
  readonly act3: ActSliceMetrics;
  readonly overallDeadTimePct: number;
  readonly overallMaxDrySpellSec: number;
  readonly totalBuys: number;
  readonly totalIncidents: number;
  readonly finalLifetimeArr: number;
  readonly finalAchievementsCount: number;
  readonly finalModelId: string;
  readonly modelUnlockTimesSec: Readonly<Record<string, number>>;
  readonly yoloHunksAccepted: number;
  readonly yoloUnlockAct2Sec: number | null;
  readonly act3EscalationsQueued: number;
  readonly act3EscalationsResolved: number;
  readonly act3EscalationsPerMin: number;
}

/** Multi-seed aggregate summary for one personality across a Full V1 3-act campaign. */
export interface CampaignPersonalityAggregate {
  readonly personality: BotPersonality;
  readonly runs: readonly CampaignRunMetrics[];
  readonly allCompleted: boolean;
  readonly allReachedAct2: boolean;
  readonly allLayoffsTriggered: boolean;
  readonly allJobHopped: boolean;
  readonly allBossesDefeated: boolean;
  readonly allExpectedEndingsMatched: boolean;
  readonly totalBossFailures: number;
  readonly act1DurationSec: MetricStats;
  readonly act2DurationSec: MetricStats;
  readonly act3DurationSec: MetricStats;
  readonly totalCampaignSec: MetricStats;
  readonly act2DeadTimePct: MetricStats;
  readonly act3DeadTimePct: MetricStats;
  readonly act2MaxDrySpellSec: MetricStats;
  readonly act3MaxDrySpellSec: MetricStats;
  readonly act2Buys: MetricStats;
  readonly act3Buys: MetricStats;
  readonly totalIncidents: MetricStats;
  readonly finalLifetimeArr: MetricStats;
  readonly yoloHunksAccepted: MetricStats;
  readonly yoloUnlockAct2Sec: MetricStats;
  readonly act3EscalationsPerMin: MetricStats;
}

/** Full multi-seed 3-act campaign simulation result for both Careful and YOLO bots. */
export interface CampaignSuiteResult {
  readonly variant: string;
  readonly seeds: readonly number[];
  readonly dtSec: number;
  readonly careful: CampaignPersonalityAggregate;
  readonly yolo: CampaignPersonalityAggregate;
  readonly totalParityDiffPct: number;
  readonly act2ParityDiffPct: number;
  readonly act3ParityDiffPct: number;
  readonly yoloToCarefulIncidentRatio: number;
  readonly runtimeMs: number;
}
