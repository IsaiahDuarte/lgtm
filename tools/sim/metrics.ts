import type { Command } from "../../src/core/commands";
import { EVENTS_TUNING } from "../../src/core/content/events";
import type { DomainEvent } from "../../src/core/events";
import { activeModelDef, sumUpgradeEffect } from "../../src/core/formulas";
import { getTicketDef } from "../../src/core/progression/tickets";
import type { GameState } from "../../src/core/state";
import { hasAnyAffordableUpgrade } from "./bot-upgrades";
import type { BotPersonality, MetricStats, PersonalityAggregate, SimRunMetrics } from "./types";

const EARLY_WINDOW_SEC = 180;
const FIRST_10M_WINDOW_SEC = 600;
const INCIDENT_WINDOW_SEC = 120;

/** Mutable per-run telemetry accumulator updated on every core.step() transition. */
export interface MetricsTracker {
  readonly seed: number;
  readonly personality: BotPersonality;
  firstPurchaseSec: number | null;
  firstShipSec: number | null;
  autoCommitSec: number | null;
  quillChatSec: number | null;
  firstIncidentSec: number | null;
  readonly buyTimesSec: number[];
  readonly ticketShipTimesSec: number[];
  readonly incidentMttrSamplesSec: number[];
  activeIncidentStartSec: number | null;
  currentDrySpellSec: number;
  maxDrySpellSec: number;
  passiveDollarsEarned: number;
  milestoneDollarsEarned: number;
  goldenPromptDirectDollars: number;
  goldenPromptBoostDeltaDollars: number;
  incidentCount: number;
  storyTicketsShipped: number;
}

/** Creates an empty telemetry tracker for a single Act 1 simulation run. */
export function createMetricsTracker(seed: number, personality: BotPersonality): MetricsTracker {
  return {
    seed,
    personality,
    firstPurchaseSec: null,
    firstShipSec: null,
    autoCommitSec: null,
    quillChatSec: null,
    firstIncidentSec: null,
    buyTimesSec: [],
    ticketShipTimesSec: [],
    incidentMttrSamplesSec: [],
    activeIncidentStartSec: null,
    currentDrySpellSec: 0,
    maxDrySpellSec: 0,
    passiveDollarsEarned: 0,
    milestoneDollarsEarned: 0,
    goldenPromptDirectDollars: 0,
    goldenPromptBoostDeltaDollars: 0,
    incidentCount: 0,
    storyTicketsShipped: 0,
  };
}

function recordEvents(
  tracker: MetricsTracker,
  after: GameState,
  events: readonly DomainEvent[],
): number {
  let stepMilestoneDollars = 0;
  const now = after.clock.elapsedSec;

  for (const event of events) {
    if (event.type === "MilestoneAchieved") {
      tracker.milestoneDollarsEarned += event.rewardDollars;
      stepMilestoneDollars += event.rewardDollars;
    } else if (event.type === "UpgradePurchased") {
      tracker.firstPurchaseSec ??= now;
      tracker.buyTimesSec.push(now);
      if (event.upgradeId === "auto_commit") tracker.autoCommitSec ??= now;
      if (event.upgradeId === "quill_chat") tracker.quillChatSec ??= now;
    } else if (event.type === "TicketShipped") {
      tracker.firstShipSec ??= now;
      if (!getTicketDef(event.ticketId).isFiller) {
        tracker.storyTicketsShipped += 1;
        tracker.ticketShipTimesSec.push(now);
      }
    } else if (event.type === "IncidentTriggered") {
      tracker.incidentCount += 1;
      tracker.firstIncidentSec ??= now;
      tracker.activeIncidentStartSec = now;
    } else if (event.type === "IncidentResolved") {
      if (tracker.activeIncidentStartSec !== null) {
        tracker.incidentMttrSamplesSec.push(now - tracker.activeIncidentStartSec);
        tracker.activeIncidentStartSec = null;
      }
    }
  }
  return stepMilestoneDollars;
}

function recordGoldenStreamBoost(tracker: MetricsTracker, before: GameState): void {
  const active = before.events.activeEvent;
  if (active?.kind !== "golden_prompt" || active.phase !== "active") return;
  const speedMult = 1 + sumUpgradeEffect(before, "stream_speed_pct");
  const flowMult = before.flow.activeRemainingSec > 0 ? EVENTS_TUNING.flow.speedMultiplier : 1;
  const normalSec = activeModelDef(before).streamDurationSec / (speedMult * flowMult);
  const boostedSec = normalSec / active.speedMultiplier;
  const savedSec = Math.max(0, normalSec - boostedSec);
  tracker.goldenPromptBoostDeltaDollars += savedSec * before.product.dollarsPerSec;
}

/** Updates telemetry after applying a single Command through core.step(). */
export function recordStepMetrics(
  tracker: MetricsTracker,
  command: Command,
  before: GameState,
  after: GameState,
  events: readonly DomainEvent[],
): void {
  const stepMilestoneDollars = recordEvents(tracker, after, events);
  const dollarDelta = after.currencies.dollars - before.currencies.dollars;

  if (command.type === "Tick") {
    const passiveGain = Math.max(0, dollarDelta - stepMilestoneDollars);
    tracker.passiveDollarsEarned += passiveGain;
    if (hasAnyAffordableUpgrade(after)) {
      tracker.currentDrySpellSec = 0;
    } else {
      tracker.currentDrySpellSec += command.dt;
      tracker.maxDrySpellSec = Math.max(tracker.maxDrySpellSec, tracker.currentDrySpellSec);
    }
  } else if (command.type === "TapGoldenPrompt" && dollarDelta > stepMilestoneDollars) {
    tracker.goldenPromptDirectDollars += dollarDelta - stepMilestoneDollars;
  } else if (command.type === "Prompt" && events.some((ev) => ev.type === "HunkStreamed")) {
    recordGoldenStreamBoost(tracker, before);
  }
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const hi = sorted[mid];
  if (hi === undefined) return null;
  if (sorted.length % 2 === 1) return hi;
  const lo = sorted[mid - 1] ?? hi;
  return (lo + hi) / 2;
}

function buyMedianGapInWindow(buyTimes: readonly number[], windowEndSec: number): number | null {
  const inWindow = buyTimes.filter((t) => t <= windowEndSec);
  if (inWindow.length < 2) return null;
  const gaps: number[] = [];
  for (let i = 1; i < inWindow.length; i += 1) {
    const curr = inWindow[i];
    const prev = inWindow[i - 1];
    if (curr !== undefined && prev !== undefined) gaps.push(curr - prev);
  }
  return median(gaps);
}

function computeDerivedRates(
  tracker: MetricsTracker,
  state: GameState,
): {
  readonly totalDollarsEarned: number;
  readonly goldenPromptIncomeSharePct: number;
  readonly avgIncidentMttrSec: number | null;
  readonly reviewRatio: number;
  readonly incidentsPer120Sec: number;
  readonly deadTimePct: number;
} {
  const activeTime = Math.max(1, state.stats.activeTimeSec);
  const totalDollarsEarned =
    tracker.passiveDollarsEarned +
    tracker.milestoneDollarsEarned +
    tracker.goldenPromptDirectDollars;
  const gpTotal = tracker.goldenPromptDirectDollars + tracker.goldenPromptBoostDeltaDollars;
  const goldenPromptIncomeSharePct =
    totalDollarsEarned > 0 ? (gpTotal / totalDollarsEarned) * 100 : 0;
  const mttrSamples = tracker.incidentMttrSamplesSec;
  const avgIncidentMttrSec =
    mttrSamples.length > 0 ? mttrSamples.reduce((a, b) => a + b, 0) / mttrSamples.length : null;
  const reviewRatio = state.stats.hunksReviewed / Math.max(1, state.stats.hunksAccepted);
  return {
    totalDollarsEarned,
    goldenPromptIncomeSharePct,
    avgIncidentMttrSec,
    reviewRatio,
    incidentsPer120Sec: tracker.incidentCount / (activeTime / INCIDENT_WINDOW_SEC),
    deadTimePct: (state.stats.deadTimeSec / activeTime) * 100,
  };
}

function extractFinalStateStats(
  state: GameState,
): Pick<
  SimRunMetrics,
  | "goldenPromptsTapped"
  | "bugsCaughtByReview"
  | "bugsCaughtByCi"
  | "bugsShipped"
  | "finalUsers"
  | "finalArr"
  | "finalXp"
  | "finalLessons"
  | "totalTicketsShipped"
> {
  return {
    goldenPromptsTapped: state.stats.goldenPromptsTapped,
    bugsCaughtByReview: state.stats.bugsCaughtByReview,
    bugsCaughtByCi: state.stats.bugsCaughtByCi,
    bugsShipped: state.stats.bugsShipped,
    finalUsers: state.product.users,
    finalArr: state.product.arr,
    finalXp: state.currencies.xp,
    finalLessons: state.currencies.lessons,
    totalTicketsShipped: state.stats.ticketsShipped,
  };
}

/** Converts a completed run's tracker + final GameState into immutable SimRunMetrics. */
export function finalizeRunMetrics(
  tracker: MetricsTracker,
  state: GameState,
  targetStoryTickets: number,
): SimRunMetrics {
  const rates = computeDerivedRates(tracker, state);
  return {
    ...extractFinalStateStats(state),
    seed: tracker.seed,
    personality: tracker.personality,
    completedAct1: tracker.storyTicketsShipped >= targetStoryTickets,
    completionTimeSec: state.clock.elapsedSec,
    firstPurchaseSec: tracker.firstPurchaseSec,
    firstShipSec: tracker.firstShipSec,
    autoCommitSec: tracker.autoCommitSec,
    quillChatSec: tracker.quillChatSec,
    firstIncidentSec: tracker.firstIncidentSec,
    earlyBuyCount3m: tracker.buyTimesSec.filter((t) => t <= EARLY_WINDOW_SEC).length,
    earlyBuyMedianGapSec: buyMedianGapInWindow(tracker.buyTimesSec, EARLY_WINDOW_SEC),
    first10mBuyMedianGapSec: buyMedianGapInWindow(tracker.buyTimesSec, FIRST_10M_WINDOW_SEC),
    maxDrySpellSec: tracker.maxDrySpellSec,
    deadTimePct: rates.deadTimePct,
    totalDollarsEarned: rates.totalDollarsEarned,
    passiveDollarsEarned: tracker.passiveDollarsEarned,
    milestoneDollarsEarned: tracker.milestoneDollarsEarned,
    goldenPromptDirectDollars: tracker.goldenPromptDirectDollars,
    goldenPromptBoostDeltaDollars: tracker.goldenPromptBoostDeltaDollars,
    goldenPromptIncomeSharePct: rates.goldenPromptIncomeSharePct,
    incidentCount: tracker.incidentCount,
    incidentsPer120Sec: rates.incidentsPer120Sec,
    avgIncidentMttrSec: rates.avgIncidentMttrSec,
    totalBuys: tracker.buyTimesSec.length,
    swipeRatio: Math.max(0, 1 - rates.reviewRatio),
    reviewRatio: rates.reviewRatio,
    storyTicketsShipped: tracker.storyTicketsShipped,
    ticketShipTimesSec: tracker.ticketShipTimesSec,
  };
}

function summarize(values: readonly (number | null)[]): MetricStats {
  const valid = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (valid.length === 0) return { mean: Number.NaN, min: Number.NaN, max: Number.NaN };
  const sum = valid.reduce((acc, v) => acc + v, 0);
  return { mean: sum / valid.length, min: Math.min(...valid), max: Math.max(...valid) };
}

/** Aggregates per-seed runs into mean/min/max stats for one personality. */
export function aggregatePersonalityRuns(
  personality: BotPersonality,
  runs: readonly SimRunMetrics[],
): PersonalityAggregate {
  return {
    personality,
    runs,
    allCompleted: runs.every((r) => r.completedAct1),
    completionTimeSec: summarize(runs.map((r) => r.completionTimeSec)),
    firstPurchaseSec: summarize(runs.map((r) => r.firstPurchaseSec)),
    firstShipSec: summarize(runs.map((r) => r.firstShipSec)),
    autoCommitSec: summarize(runs.map((r) => r.autoCommitSec)),
    quillChatSec: summarize(runs.map((r) => r.quillChatSec)),
    firstIncidentSec: summarize(runs.map((r) => r.firstIncidentSec)),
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
