import { dollars, ratio, seconds, xp } from "../../units";

/**
 * Acts 2 and 3 mechanical tuning knobs (spec-v1.md §4-§7).
 * All Act 2-3 logic reads these named constants so zero magic numbers live in core logic.
 */
export const ACT23_TUNING = {
  tokens: {
    maxPlanRefillPctPerLevel: 0.1,
  },
  /**
   * Agent/Swarm auto-prompt cadence: `intervalSec` (0.45s) is the pre-floor scaling anchor
   * paired with `referenceStreamDurationSec` (0.45s), intentionally lower than `minIntervalSec`
   * (0.95s) so normal play holds a readable 0.95s steady-state beat while energized bursts
   * (Flow/Golden/Autopilot) accelerate down to `burstMinIntervalSec` (0.45s) without strobing.
   */
  autoPrompt: {
    intervalSec: seconds(0.45),
    minIntervalSec: seconds(0.95),
    burstMinIntervalSec: seconds(0.45),
    referenceStreamDurationSec: seconds(0.45),
  },
  yolo: {
    speedMultiplier: 1.4,
    bugChanceMultiplier: 2.2,
    incidentHazardMultiplier: 4.0,
    incidentCooldownDivisor: 1.5,
    act3BaseIncidentCooldownSec: seconds(115),
    rmRfChancePerHunk: ratio(0.002),
    rmRfRecoveryXp: xp(50),
  },
  friday: {
    dayCycleLength: 5,
    fridayDayIndex: 4,
    shipRewardMultiplier: 2,
    incidentHazardMultiplier: 3,
  },
  quirks: {
    wandersBugWeight: 4,
    deletesTestsBugWeight: 4,
    conflictsTriggerChance: ratio(0.08),
    conflictDurationSec: seconds(15),
    conflictBonusXp: xp(25),
    reasoningMonologueXp: xp(5),
    quill3StallChance: ratio(0.4),
  },
  ambient: {
    keyboardCatRatePerMin: 0.06,
  },
  progression: {
    act2CompletionTickets: 20,
    act2LayoffsTicketCount: 10,
    maxLayoffBacklogInsert: 20,
    act3CompletionTickets: 20,
    act3TheoBeatTicketCount: 5,
  },
  skills: {
    maxChurnResistance: ratio(0.8),
    maxReviewBotCatchRate: ratio(0.95),
    reviewBotDurationSec: seconds(2),
    noReviewDurationSec: seconds(0.5),
    autoRollbackDelaySec: seconds(3),
    maxSwarmLanesCap: 8,
    minTriageMatches: 1,
    maxRunbookTriageReduction: 2,
  },
  offline: {
    maxOfflineSec: seconds(28800),
    revenueRateMultiplier: 0.5,
    incidentUserLossPct: ratio(0.05),
    maxOfflineUserLossPct: ratio(0.25),
    baseUnreadPerMinute: 1.5,
  },
  boss: {
    defaultSustainedHunksPerSec: 1.5,
    defaultSustainedReviewRate: 0.4,
    defaultSustainedMttrSec: seconds(15),
    sustainedSmoothingAlpha: 0.15,
    hunksPowerWindowFactor: 0.35,
    reviewPowerWindowFactor: 0.35,
    capacityScaleUnit: 100,
    capacityMinRatio: 2,
    capacityLogMultiplier: 3,
    minSustainedDurationSec: seconds(0.1),
    manualThroughputFactor: 0.75,
    automatedThroughputFactor: 1,
    retryCooldownSec: seconds(30),
    minRewardDollars: dollars(100),
    auditWrongTapPenaltySec: seconds(2),
    auditCleanLinesCount: 8,
  },
} as const;
