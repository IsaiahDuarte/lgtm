import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parsePlaytestLog } from "./sim/playtest-parse";
import type { PlaytestLog } from "./sim/playtest-parse";
import { runMultiSeedSuite } from "./sim/runner";
import { DEFAULT_SIM_SEEDS } from "./sim/types";
import type { BotPersonality, SimRunMetrics, SimSuiteResult } from "./sim/types";

export type { PlaytestLog } from "./sim/playtest-parse";
export { parsePlaytestLog } from "./sim/playtest-parse";

/** Summary comparing a real playtest log against Careful and YOLO sim baselines. */
export interface PlaytestComparison {
  readonly closestPersonality: BotPersonality;
  readonly playerSwipeRatio: number;
  readonly playerReviewRatio: number;
  readonly playerDeadTimePct: number;
  readonly playerBuyMedianGapSec: number | null;
  readonly playerEarlyBuyMedianGapSec: number | null;
  readonly humanSpeedFactorVsCareful: number | null;
  readonly humanSpeedFactorVsYolo: number | null;
  readonly humanSpeedFactorClosest: number | null;
  readonly comparedTicketsCount: number;
  readonly carefulMedianTicketTimeSec: readonly number[];
  readonly yoloMedianTicketTimeSec: readonly number[];
  readonly markdown: string;
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const hi = sorted[mid];
  if (hi === undefined) return null;
  if (sorted.length % 2 === 1) return hi;
  return ((sorted[mid - 1] ?? hi) + hi) / 2;
}

function medianBuyGap(timestamps: readonly number[], maxSec?: number): number | null {
  const filtered = maxSec === undefined ? [...timestamps] : timestamps.filter((t) => t <= maxSec);
  const sorted = filtered.sort((a, b) => a - b);
  if (sorted.length < 2) return null;
  const gaps: number[] = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const curr = sorted[i];
    const prev = sorted[i - 1];
    if (curr !== undefined && prev !== undefined) gaps.push(curr - prev);
  }
  return median(gaps);
}

function meanTicketTimeline(runs: readonly SimRunMetrics[]): readonly number[] {
  const maxLen = runs.reduce((acc, r) => Math.max(acc, r.ticketShipTimesSec.length), 0);
  const timeline: number[] = [];
  for (let i = 0; i < maxLen; i += 1) {
    const samples = runs
      .map((r) => r.ticketShipTimesSec[i])
      .filter((v): v is number => v !== undefined);
    if (samples.length > 0) {
      timeline.push(samples.reduce((a, b) => a + b, 0) / samples.length);
    }
  }
  return timeline;
}

function estimateSpeedFactor(
  playerTimes: readonly number[],
  simTimeline: readonly number[],
): number | null {
  const count = Math.min(playerTimes.length, simTimeline.length);
  if (count === 0) return null;
  const ratios: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const pTime = playerTimes[i];
    const sTime = simTimeline[i];
    if (pTime !== undefined && sTime !== undefined && sTime > 0) {
      ratios.push(pTime / sTime);
    }
  }
  return median(ratios);
}

function fmtOpt(val: number | null, unit: string, digits = 1): string {
  return val !== null && Number.isFinite(val) ? `${val.toFixed(digits)}${unit}` : "N/A";
}

type ComparisonRow = readonly [string, string, string, string];

function buildTimingRows(
  log: PlaytestLog,
  suite: SimSuiteResult,
  summary: Omit<PlaytestComparison, "markdown">,
): readonly ComparisonRow[] {
  const c = suite.careful;
  const y = suite.yolo;
  return [
    [
      "First purchase",
      fmtOpt(log.firstPurchaseSec, "s"),
      fmtOpt(c.firstPurchaseSec.mean, "s"),
      fmtOpt(y.firstPurchaseSec.mean, "s"),
    ],
    [
      "First ship",
      fmtOpt(log.firstShipSec, "s"),
      fmtOpt(c.firstShipSec.mean, "s"),
      fmtOpt(y.firstShipSec.mean, "s"),
    ],
    [
      "Early buy gap (0–3m)",
      fmtOpt(summary.playerEarlyBuyMedianGapSec, "s"),
      fmtOpt(c.earlyBuyMedianGapSec.mean, "s"),
      fmtOpt(y.earlyBuyMedianGapSec.mean, "s"),
    ],
    [
      "Overall buy gap",
      fmtOpt(summary.playerBuyMedianGapSec, "s"),
      fmtOpt(c.first10mBuyMedianGapSec.mean, "s"),
      fmtOpt(y.first10mBuyMedianGapSec.mean, "s"),
    ],
  ];
}

function buildBehaviorRows(
  log: PlaytestLog,
  suite: SimSuiteResult,
  summary: Omit<PlaytestComparison, "markdown">,
): readonly ComparisonRow[] {
  const c = suite.careful;
  const y = suite.yolo;
  return [
    [
      "Swipe LGTM ratio",
      summary.playerSwipeRatio.toFixed(2),
      c.swipeRatio.mean.toFixed(2),
      y.swipeRatio.mean.toFixed(2),
    ],
    [
      "Dead time %",
      `${summary.playerDeadTimePct.toFixed(1)}%`,
      `${c.deadTimePct.mean.toFixed(1)}%`,
      `${y.deadTimePct.mean.toFixed(1)}%`,
    ],
    [
      "Incidents",
      String(log.incidentCount),
      c.incidentCount.mean.toFixed(1),
      y.incidentCount.mean.toFixed(1),
    ],
    ["Tickets shipped", String(log.ticketShipTimesSec.length), "20.0", "20.0"],
  ];
}

function buildComparisonMarkdown(
  log: PlaytestLog,
  suite: SimSuiteResult,
  summary: Omit<PlaytestComparison, "markdown">,
): string {
  const rows = [...buildTimingRows(log, suite, summary), ...buildBehaviorRows(log, suite, summary)];
  const speedText = `${fmtOpt(summary.humanSpeedFactorClosest, "x", 2)} vs ${summary.closestPersonality} (Careful ${fmtOpt(summary.humanSpeedFactorVsCareful, "x", 2)} / YOLO ${fmtOpt(summary.humanSpeedFactorVsYolo, "x", 2)} across ${String(summary.comparedTicketsCount)} tickets)`;
  return [
    "### Playtest vs. Act 1 Sim Baselines",
    "",
    "| Metric | Real Player | Careful Sim | YOLO Sim |",
    "| --- | --- | --- | --- |",
    ...rows.map(([m, p, cv, yv]) => `| ${m} | ${p} | ${cv} | ${yv} |`),
    "",
    `- **Closest personality:** ${summary.closestPersonality} (swipe ratio ${summary.playerSwipeRatio.toFixed(2)})`,
    `- **Estimated human-speed factor (playerTime / simTime):** ${speedText}`,
  ].join("\n");
}

/** Compares a validated PlaytestLog against a Careful + YOLO simulation suite. */
export function comparePlaytestToSuite(
  log: PlaytestLog,
  suite: SimSuiteResult,
): PlaytestComparison {
  const accepted = Math.max(1, log.hunksAccepted);
  const playerReviewRatio = Math.min(1, log.hunksReviewed / accepted);
  const playerSwipeRatio = Math.max(0, 1 - playerReviewRatio);
  const playerDeadTimePct = log.activeTimeSec > 0 ? (log.deadTimeSec / log.activeTimeSec) * 100 : 0;
  const closestPersonality: BotPersonality =
    Math.abs(playerSwipeRatio - suite.careful.swipeRatio.mean) <=
    Math.abs(playerSwipeRatio - suite.yolo.swipeRatio.mean)
      ? "careful"
      : "yolo";

  const carefulTimeline = meanTicketTimeline(suite.careful.runs);
  const yoloTimeline = meanTicketTimeline(suite.yolo.runs);
  const vsCareful = estimateSpeedFactor(log.ticketShipTimesSec, carefulTimeline);
  const vsYolo = estimateSpeedFactor(log.ticketShipTimesSec, yoloTimeline);
  const coreSummary = {
    closestPersonality,
    playerSwipeRatio,
    playerReviewRatio,
    playerDeadTimePct,
    playerBuyMedianGapSec: medianBuyGap(log.buyTimestampsSec),
    playerEarlyBuyMedianGapSec: medianBuyGap(log.buyTimestampsSec, 180),
    humanSpeedFactorVsCareful: vsCareful,
    humanSpeedFactorVsYolo: vsYolo,
    humanSpeedFactorClosest: closestPersonality === "careful" ? vsCareful : vsYolo,
    comparedTicketsCount: Math.min(log.ticketShipTimesSec.length, carefulTimeline.length),
    carefulMedianTicketTimeSec: carefulTimeline,
    yoloMedianTicketTimeSec: yoloTimeline,
  };
  return { ...coreSummary, markdown: buildComparisonMarkdown(log, suite, coreSummary) };
}

/** CLI entrypoint: reads an exported playtest JSON file and compares it to Act 1 sim baselines. */
export function runComparePlaytestCli(filePath: string | undefined): boolean {
  if (filePath === undefined || filePath.trim().length === 0) {
    console.error("Usage: npx tsx tools/compare-playtest.ts <path-to-playtest-log.json>");
    return false;
  }
  const rawText = readFileSync(resolve(filePath), "utf8");
  const parsedJson: unknown = JSON.parse(rawText);
  const validated = parsePlaytestLog(parsedJson);
  if (!validated.ok) {
    console.error(`[compare-playtest] Invalid playtest log: ${validated.error}`);
    return false;
  }
  const seeds = validated.value.seed !== undefined ? [validated.value.seed] : DEFAULT_SIM_SEEDS;
  const suite = runMultiSeedSuite(seeds, "playtest-baseline");
  const comparison = comparePlaytestToSuite(validated.value, suite);
  console.log(comparison.markdown);
  return true;
}

const isDirectEntry =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  if (!runComparePlaytestCli(process.argv[2])) {
    process.exitCode = 1;
  }
}
