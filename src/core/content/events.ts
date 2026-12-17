import { dollars, hunkCount, lessons, ratio, seconds, tokens, users, xp } from "../units";
import type { CoreTuningDef, EventsTuningDef } from "./tuning-schemas";

/**
 * Initial Act 1 core simulation tuning knobs (Rule Zero hypothesis — tuned in Phase 2 sim).
 * Zero magic numbers belong in core logic; every system reads these tables.
 */
export const CORE_TUNING = {
  tokens: {
    initialCap: tokens(10),
    initialRefillPerSec: tokens(0.85),
    minPromptCost: tokens(1),
  },
  commit: {
    hunksPerCommit: hunkCount(5),
    flowMeterPerCommit: ratio(0.12),
    lazyCommitRules: [
      { maxReviewRatio: ratio(0.05), lazyMessage: "pls" },
      { maxReviewRatio: ratio(0.15), lazyMessage: "asdf" },
      { maxReviewRatio: ratio(0.3), lazyMessage: "wip" },
      { maxReviewRatio: ratio(0.5), lazyMessage: "fix" },
    ],
  },
  review: {
    baseSkimDurationSec: seconds(1),
    minSkimDurationSec: seconds(0.35),
    aiReviewTokenCost: tokens(1),
    baseSkimCatchRate: ratio(0.6),
    maxSkimCatchRate: ratio(0.95),
    eagleEyeBaseXp: xp(15),
    cleanReviewBaseXp: xp(4),
    skimCatchBaseXp: xp(8),
    queueCatchXpMultiplier: 1,
    wrongTapPenaltySec: seconds(0.5),
    ticketShipBaseXp: xp(12),
  },
  pipeline: {
    ciStageDurationSec: seconds(8),
    ciChecksCount: 4,
    priyaReviewDurationSec: seconds(7),
    priyaCatchRate: ratio(0.42),
    mergeStageDurationSec: seconds(1.5),
    deployStageDurationSec: seconds(2),
    bouncedPrFixTokenCost: tokens(2),
    baseCiCoverage: ratio(0.25),
    maxCiCoverage: ratio(0.95),
    flakyTestChance: ratio(0.08),
    initialMaxInFlightPrs: 1,
  },
  economy: {
    secondsPerGameYear: seconds(3600),
    baseServerCapacity: users(250),
    overloadRevenuePenalty: ratio(0.5),
    overloadHazardMultiplier: 2,
    act1CompletionTickets: 20,
    act1PromotionXpRequired: xp(155),
    hunkAcceptMinDollars: dollars(1),
    hunkAcceptIncomeSeconds: 0.05,
  },
  squawk: {
    calmBannerCooldownSec: seconds(20),
    rateLimitChatterCooldownSec: seconds(30),
    ambientBanterCooldownSec: seconds(55),
    dmDecisionCooldownSec: seconds(120),
    recentLineHistorySize: 16,
    maxChannelMessages: 100,
    skipTestsCoverageDebt: ratio(0.05),
    skipTestsTokenCapFraction: ratio(0.05),
  },
} as const satisfies CoreTuningDef;

/**
 * Initial Act 1 event, Flow State, Golden Prompt, and incident tuning knobs (spec-v1.md §5).
 */
export const EVENTS_TUNING = {
  warningDurationSec: seconds(3),
  flow: {
    baseDurationSec: seconds(12),
    speedMultiplier: 3,
    tokenCostMultiplier: 0.5,
  },
  goldenPrompt: {
    minIntervalSec: seconds(90),
    maxIntervalSec: seconds(180),
    driftDurationSec: seconds(12),
    activeDurationSec: seconds(10),
    speedMultiplier: 5,
    bugChanceMultiplier: 0,
    bonusSecondsOfIncome: seconds(22),
    minBonusDollars: dollars(12),
    warningMessage: "Incoming Golden Prompt!",
  },
  incident: {
    hazardBasePerMin: 0.026,
    hazardUsersScale: users(3600),
    severityWeights: {
      minor: 1,
      major: 2.2,
      critical: 3.5,
    },
    minCooldownSec: seconds(75),
    triageRequiredMatches: 3,
    triageTotalLines: 12,
    wrongTriageTapPenaltySec: seconds(2),
    rollbackDurationSec: seconds(60),
    hotfixNewBugChance: ratio(0.5),
    hotfixNewBugType: "off_by_one",
    userLossPctBySeverity: {
      minor: ratio(0.03),
      major: ratio(0.08),
      critical: ratio(0.15),
    },
    mttrTiers: [
      {
        tier: "S",
        maxMttrSec: seconds(12),
        lessonsReward: lessons(4),
        xpReward: xp(50),
        userLossMultiplier: 0.25,
      },
      {
        tier: "A",
        maxMttrSec: seconds(20),
        lessonsReward: lessons(3),
        xpReward: xp(35),
        userLossMultiplier: 0.5,
      },
      {
        tier: "B",
        maxMttrSec: seconds(35),
        lessonsReward: lessons(2),
        xpReward: xp(20),
        userLossMultiplier: 0.75,
      },
      {
        tier: "C",
        lessonsReward: lessons(1),
        xpReward: xp(10),
        userLossMultiplier: 1,
      },
    ],
    decoyLogLines: [
      "INFO  [HTTP] GET /healthz 200 OK (2ms)",
      "INFO  [CACHE] Redis hit ratio 98.4% on claims-session",
      "INFO  [AUTH] Refreshed JWKS signing keys from Bluefin SSO",
      "INFO  [METRICS] Flushed 48 telemetry spans to collector",
      "DEBUG [WORKER] Heartbeat ok pid=1042 rss=128MB",
      "INFO  [HTTP] GET /api/claims/summary 200 OK (18ms)",
      "INFO  [QUEUE] Drained 12 email receipts from notification-jobs",
      "INFO  [CDN] Cache-Control revalidate complete for static/app.css",
      "DEBUG [DB] Connection pool idle=14 active=2 waiting=0",
      "INFO  [CRON] Nightly digest scheduler standing by",
    ],
  },
  scriptedFirstIncident: {
    triggerAtSec: seconds(720),
    minTicketsShipped: 5,
    bugType: "stub",
    storyBeatId: "scripted_incident_start",
  },
} as const satisfies EventsTuningDef;
