import type { CampaignPersonalityAggregate, CampaignRunMetrics } from "./campaign-types";
import type { BotPersonality, MetricStats, PersonalityAggregate, SimRunMetrics } from "./types";

/** Computes the median of a numeric array, or null when empty. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const hi = sorted[mid];
  if (hi === undefined) return null;
  if (sorted.length % 2 === 1) return hi;
  const lo = sorted[mid - 1] ?? hi;
  return (lo + hi) / 2;
}

/** Summarizes numeric samples into mean/min/max stats, ignoring null/non-finite values. */
export function summarize(values: readonly (number | null)[]): MetricStats {
  const valid = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (valid.length === 0) return { mean: Number.NaN, min: Number.NaN, max: Number.NaN };
  const sum = valid.reduce((acc, v) => acc + v, 0);
  return { mean: sum / valid.length, min: Math.min(...valid), max: Math.max(...valid) };
}

/** Aggregates per-seed Act 1 runs into mean/min/max stats for one personality. */
export function aggregatePersonalityRuns(
  personality: BotPersonality,
  runs: readonly SimRunMetrics[],
): PersonalityAggregate {
  return {
    personality,
    runs,
    allCompleted: runs.every((r) => r.completedAct1),
    allHadAct1Incident: runs.every((r) => r.incidentCount >= 1),
    completionTimeSec: summarize(runs.map((r) => r.completionTimeSec)),
    firstPurchaseSec: summarize(runs.map((r) => r.firstPurchaseSec)),
    firstShipSec: summarize(runs.map((r) => r.firstShipSec)),
    autoCommitSec: summarize(runs.map((r) => r.autoCommitSec)),
    firstHunkAutomationSec: summarize(runs.map((r) => r.firstHunkAutomationSec)),
    quillChatSec: summarize(runs.map((r) => r.quillChatSec)),
    firstIncidentSec: summarize(runs.map((r) => r.firstIncidentSec)),
    reviewTapsPerMinAfter5m: summarize(runs.map((r) => r.reviewTapsPerMinAfter5m)),
    earlyBuyCount3m: summarize(runs.map((r) => r.earlyBuyCount3m)),
    earlyBuyMedianGapSec: summarize(runs.map((r) => r.earlyBuyMedianGapSec)),
    first10mBuyMedianGapSec: summarize(runs.map((r) => r.first10mBuyMedianGapSec)),
    maxDrySpellSec: summarize(runs.map((r) => r.maxDrySpellSec)),
    deadTimePct: summarize(runs.map((r) => r.deadTimePct)),
    goldenPromptIncomeSharePct: summarize(runs.map((r) => r.goldenPromptIncomeSharePct)),
    incidentCount: summarize(runs.map((r) => r.incidentCount)),
    incidentsPer120Sec: summarize(runs.map((r) => r.incidentsPer120Sec)),
    avgIncidentMttrSec: summarize(runs.map((r) => r.avgIncidentMttrSec)),
    swipeRatio: summarize(runs.map((r) => r.swipeRatio)),
    reviewRatio: summarize(runs.map((r) => r.reviewRatio)),
    totalBuys: summarize(runs.map((r) => r.totalBuys)),
  };
}

/** Aggregates multi-seed Full V1 campaign runs for one personality. */
export function aggregateCampaignRuns(
  personality: BotPersonality,
  runs: readonly CampaignRunMetrics[],
): CampaignPersonalityAggregate {
  return {
    personality,
    runs,
    allCompleted: runs.every((r) => r.completedCampaign),
    allReachedAct2: runs.every((r) => r.reachedAct2),
    allLayoffsTriggered: runs.every((r) => r.layoffsTriggered),
    allJobHopped: runs.every((r) => r.jobHopped),
    allBossesDefeated: runs.every((r) => r.allRequiredBossesDefeated),
    allExpectedEndingsMatched: runs.every((r) => r.expectedEndingMatched),
    totalBossFailures: runs.reduce((acc, r) => acc + r.bossFailures, 0),
    act1DurationSec: summarize(runs.map((r) => r.act1.durationSec)),
    act2DurationSec: summarize(runs.map((r) => r.act2DurationSec)),
    act3DurationSec: summarize(runs.map((r) => r.act3DurationSec)),
    totalCampaignSec: summarize(runs.map((r) => (r.completedCampaign ? r.totalCampaignSec : null))),
    act2DeadTimePct: summarize(runs.map((r) => r.act2.deadTimePct)),
    act3DeadTimePct: summarize(runs.map((r) => r.act3.deadTimePct)),
    act2MaxDrySpellSec: summarize(runs.map((r) => r.act2.maxDrySpellSec)),
    act3MaxDrySpellSec: summarize(runs.map((r) => r.act3.maxDrySpellSec)),
    act2Buys: summarize(runs.map((r) => r.act2.buysCount)),
    act3Buys: summarize(runs.map((r) => r.act3.buysCount)),
    totalIncidents: summarize(runs.map((r) => r.totalIncidents)),
    finalLifetimeArr: summarize(runs.map((r) => r.finalLifetimeArr)),
    yoloHunksAccepted: summarize(runs.map((r) => r.yoloHunksAccepted)),
    yoloUnlockAct2Sec: summarize(runs.map((r) => r.yoloUnlockAct2Sec)),
    act3EscalationsPerMin: summarize(runs.map((r) => r.act3EscalationsPerMin)),
  };
}
