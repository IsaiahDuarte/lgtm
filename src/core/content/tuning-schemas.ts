import type { BugSeverity, BugType } from "../domain-types";
import type { IncidentTier } from "../events";
import type { Dollars, HunkCount, Lessons, Ratio, Seconds, Tokens, Users, Xp } from "../units";

/** Commit message degradation rule keyed by recent player review ratio. */
export interface LazyCommitRuleDef {
  readonly maxReviewRatio: Ratio;
  readonly lazyMessage: string;
}

/** MTTR performance tier cutoff and postmortem payout table entry (lowest tier omits maxMttrSec). */
export interface MttrTierDef {
  readonly tier: IncidentTier;
  readonly maxMttrSec?: Seconds;
  readonly lessonsReward: Lessons;
  readonly xpReward: Xp;
  readonly userLossMultiplier: number;
}

/** Core simulation tuning knobs (Rule Zero: zero magic numbers in core logic). */
export interface CoreTuningDef {
  readonly tokens: {
    readonly initialCap: Tokens;
    readonly initialRefillPerSec: Tokens;
    readonly minPromptCost: Tokens;
  };
  readonly commit: {
    readonly hunksPerCommit: HunkCount;
    readonly flowMeterPerCommit: Ratio;
    readonly lazyCommitRules: readonly LazyCommitRuleDef[];
  };
  readonly review: {
    readonly baseSkimDurationSec: Seconds;
    readonly minSkimDurationSec: Seconds;
    readonly aiReviewTokenCost: Tokens;
    readonly baseSkimCatchRate: Ratio;
    readonly maxSkimCatchRate: Ratio;
    readonly maxAutoScanChance: Ratio;
    readonly eagleEyeBaseXp: Xp;
    readonly cleanReviewBaseXp: Xp;
    readonly cleanReviewXpPerSkimLevel: Xp;
    readonly skimCatchBaseXp: Xp;
    readonly queueCatchXpMultiplier: number;
    readonly wrongTapPenaltySec: Seconds;
    readonly ticketShipBaseXp: Xp;
  };
  readonly pipeline: {
    readonly ciStageDurationSec: Seconds;
    readonly ciChecksCount: number;
    readonly priyaReviewDurationSec: Seconds;
    readonly priyaCatchRate: Ratio;
    readonly mergeStageDurationSec: Seconds;
    readonly deployStageDurationSec: Seconds;
    readonly bouncedPrFixTokenCost: Tokens;
    readonly baseCiCoverage: Ratio;
    readonly maxCiCoverage: Ratio;
    readonly flakyTestChance: Ratio;
    readonly initialMaxInFlightPrs: number;
  };
  readonly economy: {
    readonly secondsPerGameYear: Seconds;
    readonly baseServerCapacity: Users;
    readonly overloadRevenuePenalty: Ratio;
    readonly overloadHazardMultiplier: number;
    readonly act1CompletionTickets: number;
    readonly act1PromotionXpRequired: Xp;
    readonly hunkAcceptMinDollars: Dollars;
    readonly hunkAcceptIncomeSeconds: number;
    readonly lgtmBountyMultiplier: number;
    readonly lgtmStreakBonusPerStep: number;
    readonly lgtmStreakBonusMax: number;
    readonly hunkValueBonusPerExtraLine: number;
  };
  readonly squawk: {
    readonly firstCalmBannerSec: Seconds;
    readonly calmBannerCooldownSec: Seconds;
    readonly rateLimitChatterCooldownSec: Seconds;
    readonly ambientBanterCooldownSec: Seconds;
    readonly dmDecisionCooldownSec: Seconds;
    readonly duplicateLineCooldownSec: Seconds;
    readonly recentLineHistorySize: number;
    readonly maxChannelMessages: number;
    readonly skipTestsCoverageDebt: Ratio;
    readonly skipTestsTokenCapFraction: Ratio;
  };
  readonly challenges: {
    readonly eodDemoDurationSec: Seconds;
    readonly eodDemoTargetPrs: number;
    readonly eodDemoBonusIncomeSec: Seconds;
    readonly eodDemoMinDollars: Dollars;
    readonly eodDemoRewardXp: Xp;
    readonly reviewSprintDurationSec: Seconds;
    readonly reviewSprintTargetHunks: number;
    readonly reviewSprintBonusIncomeSec: Seconds;
    readonly reviewSprintMinDollars: Dollars;
    readonly reviewSprintRewardXp: Xp;
    readonly skipTestsDurationSec: Seconds;
    readonly skipTestsTargetPrs: number;
    readonly skipTestsCashMultiplier: number;
    readonly skipTestsBonusIncomeSec: Seconds;
    readonly skipTestsMinDollars: Dollars;
    readonly skipTestsRewardXp: Xp;
    readonly cleanShipDurationSec: Seconds;
    readonly cleanShipTargetPrs: number;
    readonly cleanShipBonusIncomeSec: Seconds;
    readonly cleanShipMinDollars: Dollars;
    readonly cleanShipRewardXp: Xp;
    readonly promptSprintDurationSec: Seconds;
    readonly promptSprintTargetPrompts: number;
    readonly promptSprintBonusIncomeSec: Seconds;
    readonly promptSprintMinDollars: Dollars;
    readonly promptSprintRewardXp: Xp;
  };
}

/** Event, Flow State, Golden Prompt, and incident tuning knobs. */
export interface EventsTuningDef {
  readonly warningDurationSec: Seconds;
  readonly flow: {
    readonly baseDurationSec: Seconds;
    readonly speedMultiplier: number;
    readonly tokenCostMultiplier: number;
  };
  readonly goldenPrompt: {
    readonly minIntervalSec: Seconds;
    readonly maxIntervalSec: Seconds;
    readonly driftDurationSec: Seconds;
    readonly activeDurationSec: Seconds;
    readonly speedMultiplier: number;
    readonly bugChanceMultiplier: number;
    readonly bonusSecondsOfIncome: Seconds;
    readonly minBonusDollars: Dollars;
    readonly warningMessage: string;
  };
  readonly incident: {
    readonly hazardBasePerMin: number;
    readonly hazardUsersScale: Users;
    readonly severityWeights: Readonly<Record<BugSeverity, number>>;
    readonly minCooldownSec: Seconds;
    readonly triageRequiredMatches: number;
    readonly triageTotalLines: number;
    readonly wrongTriageTapPenaltySec: Seconds;
    readonly rollbackDurationSec: Seconds;
    readonly hotfixNewBugChance: Ratio;
    readonly hotfixNewBugType: BugType;
    readonly userLossPctBySeverity: Readonly<Record<BugSeverity, Ratio>>;
    readonly mttrTiers: readonly MttrTierDef[];
    readonly decoyLogLines: readonly string[];
  };
  readonly scriptedFirstIncident: {
    readonly triggerAtSec: Seconds;
    readonly triggerAtTickets: number;
    readonly triggerOnFirstEscapedBug: boolean;
    readonly minTicketsShipped: number;
    readonly bugType: BugType;
    readonly storyBeatId: string;
  };
}
