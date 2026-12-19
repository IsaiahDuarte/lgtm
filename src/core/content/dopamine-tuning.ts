import { dollars, hunkCount, ratio, seconds, xp } from "../units";

/** Weighted Clean Ship Jackpot multiplier tier. */
export interface ShipJackpotTier {
  readonly multiplier: number;
  readonly weight: number;
}

const SHIP_JACKPOT_TIERS: readonly ShipJackpotTier[] = [
  { multiplier: 2, weight: 50 },
  { multiplier: 3, weight: 30 },
  { multiplier: 5, weight: 15 },
  { multiplier: 10, weight: 5 },
];

/**
 * V6 P0 dopamine, automation, combo, crit, jackpot, Layoff Blitz, and Job Hop tuning knobs.
 * Rule Zero: zero magic numbers in core logic — every P0 system reads this table.
 */
export const DOPAMINE_TUNING = {
  /** Cap total bug_rate_reduction at 50% so careful Act 2 players see 8–15% real bugs. */
  bugRateReductionCap: ratio(0.5),
  /** Eagle Eye bug catch pays 2.5x LGTM base cash bounty (scaled by combo). */
  eagleEyeCashMultiplier: 2.5,
  /** Clean Auto-Scan auto-accept pays 0.75x LGTM base cash bounty (scaled by combo). */
  autoScanCleanCashMultiplier: 0.75,
  /** Ship Streak combo: +0.5x every 5 accepted hunks, capping at x5.0 at 40 combo. */
  combo: {
    stepsPerTier: 5,
    bonusPerTier: 0.5,
    maxMultiplier: 5.0,
  },
  /** "10x Engineer" Crit: 9% on LGTM / 4% on Review for x10 cash (x5 review cash), x2 credit, +XP. */
  crit: {
    chance: ratio(0.09),
    reviewChance: ratio(0.04),
    cashMultiplier: 10,
    reviewCashMultiplier: 5,
    creditMultiplier: 2,
    bonusXp: xp(20),
  },
  /** "One-Shot" Jackpot Hunk: ~1/150 chance (post-tutorial) to complete a full commit + x5 bounty + XP. */
  oneShot: {
    chance: ratio(1 / 150),
    minCareerTicketsShipped: 2,
    creditAmount: hunkCount(5),
    cashMultiplier: 5,
    bonusXp: xp(30),
  },
  /** Clean Ship Jackpot: 0 escaped bugs & combo >= 3.0x rolls weighted x2/x3/x5/x10 cash bonus. */
  shipJackpot: {
    minComboMultiplier: 3.0,
    baseBonusIncomeSec: seconds(15),
    minBaseDollars: dollars(25),
    bonusXp: xp(20),
    tiers: SHIP_JACKPOT_TIERS,
  },
  /** Bigger hunks grant +1 ticket hunk credit every N extra lines from Context Boost / Bigger Hunks. */
  hunkCredit: {
    linesPerExtraCredit: 15,
  },
  /** Readable prompt cadence floors and V7 §2.1 display tokens/sec scaling knobs. */
  cadence: {
    normalMinStreamSec: seconds(0.3),
    burstMinStreamSec: seconds(0.18),
    rawStreamMinSec: seconds(0.01),
    tokensPerLine: 10,
  },
  /** Review tap scaling so upgraded Speed Reading keeps rendered hunks to <= 2-3 taps max. */
  reviewTap: {
    maxRenderedLines: 10,
    minSpeedLevelForCap: 2,
    baseMaxTaps: 3,
    minMaxTaps: 2,
    levelsPerTapReduction: 4,
  },
  /** Agent auto-prompt pending queue cap per lane (starts at 2, scales up to 6). */
  agentQueue: {
    baseCap: 2,
    maxCap: 6,
    linesUpgradeStep: 5,
  },
  /** 60s Layoff Blitz: x3 ticket cash bonus and up to 3 blitz fillers count toward Act 2 Job Hop gate. */
  layoffBlitz: {
    durationSec: seconds(60),
    cashMultiplier: 3,
    ticketBonusIncomeSec: seconds(8),
    minTicketBonusDollars: dollars(150),
    maxGateTickets: 3,
    act2ClimaxBossGateTickets: 19,
  },
  /** Strong Act 2 -> Act 3 Job Hop power spike (Resume Multiplier + carried-over automation). */
  jobHop: {
    resumeLogCoefficient: 0.6,
    resumeMinLifetimeArr: 10,
    signingBonusDollars: dollars(25000),
    dotfilesMergeQueueLevels: 2,
    dotfilesFastStreamLevels: 5,
    dotfilesPlusPlanLevels: 4,
    seniorPlusPlanLevels: 4,
    seniorFastStreamLevels: 4,
    seniorStartingDollars: dollars(15000),
  },
} as const;
