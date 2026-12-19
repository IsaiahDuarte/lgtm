import type { IncidentResolution, UpgradeId } from "../../src/core/domain-types";

/** Default multi-seed roster used by balance-sim and check-targets. */
export const DEFAULT_SIM_SEEDS: readonly number[] = [101, 202, 303, 404, 505];

/** Fixed simulation step size in seconds (5 Hz gives 0.2 s human-tap granularity and < 2 s runs). */
export const SIM_TICK_DT_SEC = 0.2;

/** Hard safety cap so broken knob configs cannot loop forever (75 min simulated). */
export const MAX_SIM_DURATION_SEC = 4500;

/** Bot playstyle personality modeled by the human-speed simulator. */
export type BotPersonality = "careful" | "yolo";

/** Human reaction and interaction cost parameters (spec-v1.md §8). */
export interface HumanCostConfig {
  readonly tapDelaySec: number;
  readonly reviewBaseSec: number;
  readonly reviewPerLineSec: number;
  readonly reviewMinSec: number;
  readonly reviewMaxSec: number;
  readonly bannerReactionSec: number;
  readonly incidentTriageLineSec: number;
  readonly incidentDecoyMistakeChance: number;
  readonly incidentResolutionPickSec: number;
}

/** Personality configuration differentiating Careful vs. YOLO human players. */
export interface PersonalityConfig {
  readonly personality: BotPersonality;
  readonly reviewChance: number;
  readonly flowReviewChance: number;
  readonly reviewBugAccuracy: number;
  readonly bugSenseAccuracy: number;
  readonly queueMode: "rate_limit" | "empty_tokens_only";
  readonly incidentResolution: IncidentResolution;
  readonly acceptSkipTestsDm: boolean;
  readonly acceptReviewRequestDm: boolean;
  readonly upgradeWeights: Readonly<Partial<Record<UpgradeId, number>>>;
  readonly humanCosts: HumanCostConfig;
}

/** Default human interaction costs grounded directly in spec-v1.md §8. */
export const DEFAULT_HUMAN_COSTS: HumanCostConfig = {
  tapDelaySec: 0.6,
  reviewBaseSec: 1.4,
  reviewPerLineSec: 0.22,
  reviewMinSec: 1.0,
  reviewMaxSec: 3.2,
  bannerReactionSec: 1.2,
  incidentTriageLineSec: 5.2,
  incidentDecoyMistakeChance: 0.25,
  incidentResolutionPickSec: 1.8,
};

/** Careful player: reviews ~70% of hunks, prioritizes reviewing/testing/practices, rolls back. */
export const CAREFUL_BOT_CONFIG: PersonalityConfig = {
  personality: "careful",
  reviewChance: 0.82,
  flowReviewChance: 0.66,
  reviewBugAccuracy: 0.92,
  bugSenseAccuracy: 0.97,
  queueMode: "rate_limit",
  incidentResolution: "rollback",
  acceptSkipTestsDm: false,
  acceptReviewRequestDm: true,
  upgradeWeights: {
    prompt_latch: 128,
    auto_commit: 124,
    pair_agent_lite: 35,
    quill_chat: 120,
    ci_pipeline: 95,
    auto_merge: 85,
    auto_deploy: 80,
    fast_stream: 75,
    pro_plan: 72,
    plus_plan: 68,
    more_servers: 70,
    context_boost: 55,
    dnd_mode: 35,
    skim_accuracy: 112,
    review_speed: 100,
    clear_spec: 98,
    bug_sense: 95,
    unit_tests: 92,
    eagle_eye: 88,
    tdd_habit: 82,
    flaky_retry: 78,
    prompt_efficiency: 70,
    coffee_pot: 62,
    deep_focus: 58,
    bigger_hunks: 40,
    type_check: 95,
    linter: 90,
    secret_scanner: 85,
    coverage_gate: 80,
    postmortem_template: 65,
  },
  humanCosts: DEFAULT_HUMAN_COSTS,
};

/** YOLO player: swipes LGTM on ~95% of hunks, prioritizes speed/tokens/pipeline/infra, hotfixes. */
export const YOLO_BOT_CONFIG: PersonalityConfig = {
  personality: "yolo",
  reviewChance: 0.05,
  flowReviewChance: 0.03,
  reviewBugAccuracy: 0.78,
  bugSenseAccuracy: 0.9,
  queueMode: "empty_tokens_only",
  incidentResolution: "hotfix",
  acceptSkipTestsDm: true,
  acceptReviewRequestDm: false,
  upgradeWeights: {
    prompt_latch: 132,
    auto_commit: 126,
    pair_agent_lite: 128,
    quill_chat: 125,
    fast_stream: 95,
    pro_plan: 92,
    plus_plan: 88,
    auto_merge: 86,
    auto_deploy: 82,
    more_servers: 80,
    ci_pipeline: 76,
    context_boost: 60,
    dnd_mode: 30,
    prompt_efficiency: 100,
    coffee_pot: 92,
    deep_focus: 86,
    clear_spec: 80,
    unit_tests: 74,
    flaky_retry: 72,
    tdd_habit: 70,
    bigger_hunks: 62,
    review_speed: 55,
    skim_accuracy: 48,
    eagle_eye: 42,
    bug_sense: 40,
    postmortem_template: 95,
    linter: 88,
    type_check: 85,
    secret_scanner: 82,
    coverage_gate: 78,
  },
  humanCosts: DEFAULT_HUMAN_COSTS,
};

/** Complete metrics measured for one seed + one bot personality run of Act 1. */
export interface SimRunMetrics {
  readonly seed: number;
  readonly personality: BotPersonality;
  readonly completedAct1: boolean;
  readonly completionTimeSec: number;
  readonly firstPurchaseSec: number | null;
  readonly firstShipSec: number | null;
  readonly autoCommitSec: number | null;
  readonly firstHunkAutomationSec: number | null;
  readonly quillChatSec: number | null;
  readonly firstIncidentSec: number | null;
  readonly reviewTapsPerMinAfter5m: number;
  readonly batchSkimCount: number;
  readonly teachRulesUnlocked: number;
  readonly earlyBuyCount3m: number;
  readonly earlyBuyMedianGapSec: number | null;
  readonly first10mBuyMedianGapSec: number | null;
  readonly maxDrySpellSec: number;
  readonly deadTimePct: number;
  readonly totalDollarsEarned: number;
  readonly passiveDollarsEarned: number;
  readonly milestoneDollarsEarned: number;
  readonly goldenPromptDirectDollars: number;
  readonly goldenPromptBoostDeltaDollars: number;
  readonly goldenPromptIncomeSharePct: number;
  readonly goldenPromptsTapped: number;
  readonly incidentCount: number;
  readonly incidentsPer120Sec: number;
  readonly avgIncidentMttrSec: number | null;
  readonly totalBuys: number;
  readonly swipeRatio: number;
  readonly reviewRatio: number;
  readonly bugsCaughtByReview: number;
  readonly bugsCaughtByCi: number;
  readonly bugsShipped: number;
  readonly finalUsers: number;
  readonly finalArr: number;
  readonly finalXp: number;
  readonly finalLessons: number;
  readonly storyTicketsShipped: number;
  readonly totalTicketsShipped: number;
  readonly ticketShipTimesSec: readonly number[];
}

/** Mean/min/max summary across seeds for one metric. */
export interface MetricStats {
  readonly mean: number;
  readonly min: number;
  readonly max: number;
}

/** Multi-seed aggregate summary for one personality. */
export interface PersonalityAggregate {
  readonly personality: BotPersonality;
  readonly runs: readonly SimRunMetrics[];
  readonly allCompleted: boolean;
  readonly completionTimeSec: MetricStats;
  readonly firstPurchaseSec: MetricStats;
  readonly firstShipSec: MetricStats;
  readonly autoCommitSec: MetricStats;
  readonly firstHunkAutomationSec: MetricStats;
  readonly quillChatSec: MetricStats;
  readonly firstIncidentSec: MetricStats;
  readonly reviewTapsPerMinAfter5m: MetricStats;
  readonly allHadAct1Incident: boolean;
  readonly earlyBuyCount3m: MetricStats;
  readonly earlyBuyMedianGapSec: MetricStats;
  readonly first10mBuyMedianGapSec: MetricStats;
  readonly maxDrySpellSec: MetricStats;
  readonly deadTimePct: MetricStats;
  readonly goldenPromptIncomeSharePct: MetricStats;
  readonly incidentCount: MetricStats;
  readonly incidentsPer120Sec: MetricStats;
  readonly avgIncidentMttrSec: MetricStats;
  readonly swipeRatio: MetricStats;
  readonly reviewRatio: MetricStats;
  readonly totalBuys: MetricStats;
}

/** Full multi-seed simulation output for both personalities. */
export interface SimSuiteResult {
  readonly variant: string;
  readonly seeds: readonly number[];
  readonly careful: PersonalityAggregate;
  readonly yolo: PersonalityAggregate;
  readonly parityDiffPct: number;
  readonly yoloToCarefulIncidentRatio: number;
  readonly runtimeMs: number;
}

/** Single target assertion result checked against docs/targets.md. */
export interface TargetCheckItem {
  readonly id: string;
  readonly label: string;
  readonly scope: "careful" | "yolo" | "cross";
  readonly expected: string;
  readonly actual: string;
  readonly passed: boolean;
}
