import { describe, expect, it } from "vitest";
import type { DomainEvent } from "../src/core/events";
import { getAct1StoryTickets } from "../src/core/progression/tickets";
import { createInitialState } from "../src/core/state";
import type { GameState } from "../src/core/state";
import { arr, dollars, seconds, users, xp } from "../src/core/units";
import { createPlaytestLog } from "../src/platform/playtest-log";
import { comparePlaytestToSuite, parsePlaytestLog } from "./compare-playtest";
import { runCampaignSuiteWithFinals, runSingleCampaignSimulation } from "./sim/campaign-runner";
import { evaluateCampaignTargets } from "./sim/campaign-targets";
import { CAMPAIGN_PROFILES, HOLDOUT_SIM_SEEDS } from "./sim/campaign-types";
import { runEndlessSuiteFromFinals } from "./sim/endless-runner";
import { evaluateEndlessTargets } from "./sim/endless-targets";
import { runMultiSeedSuite, runSingleSimulation } from "./sim/runner";
import { evaluateSuiteTargets } from "./sim/targets";
import { CAREFUL_BOT_CONFIG, DEFAULT_SIM_SEEDS, YOLO_BOT_CONFIG } from "./sim/types";

const SIM_TEST_TIMEOUT_MS = 60_000;

function stateAtTime(base: GameState, elapsedSec: number, deadTimeSec = 0): GameState {
  return {
    ...base,
    clock: { ...base.clock, elapsedSec: seconds(elapsedSec) },
    stats: {
      ...base.stats,
      activeTimeSec: seconds(elapsedSec),
      deadTimeSec: seconds(deadTimeSec),
    },
  };
}

function makeShipEvent(ticketId: string, prId: string, u: number, a: number): DomainEvent {
  return {
    type: "TicketShipped",
    ticketId,
    prId,
    usersGained: users(u),
    arrGained: arr(a),
    escapedBugCount: 0,
  };
}

function buildRealPlaytestExportJson(yoloTicketTimes: readonly number[]): string {
  const base = createInitialState(101);
  const recorder = createPlaytestLog();
  const storyTickets = getAct1StoryTickets().slice(0, 8);
  const scaledTimes = yoloTicketTimes.slice(0, 8).map((t) => Number((t * 1.25).toFixed(2)));
  const timed: { readonly t: number; readonly ev: DomainEvent }[] = [];

  for (const [i, t] of [4.5, 19.5, 36.0, 58.0, 88.0, 130.0, 195.0, 260.0].entries()) {
    timed.push({
      t,
      ev: {
        type: "UpgradePurchased",
        category: "tools",
        upgradeId: "context_boost",
        newLevel: i + 1,
      },
    });
  }
  for (let i = 0; i < storyTickets.length; i += 1) {
    const ticket = storyTickets[i];
    const t = scaledTimes[i];
    if (ticket !== undefined && t !== undefined) {
      timed.push({ t, ev: makeShipEvent(ticket.id, `pr-${String(i + 1)}`, 10, 1000) });
    }
  }
  timed.push({ t: 310, ev: makeShipEvent("t-bug-submit-does-nothing#42", "pr-bug-42", 8, 1200) });
  timed.sort((a, b) => a.t - b.t);
  for (const item of timed) {
    recorder.recordDomainEvents([item.ev], stateAtTime(base, item.t), Math.round(item.t * 1000));
  }

  // Record 94 LGTM swipes + 6 reviews (3 Eagle Eye catches + 3 clean reviews) -> 0.94 swipe ratio.
  const interactionEvents: DomainEvent[] = [];
  for (let i = 0; i < 94; i += 1) {
    interactionEvents.push({
      type: "HunkAccepted",
      hunkId: `h-lgtm-${String(i)}`,
      viaLgtm: true,
      hadBug: false,
      bountyDollars: dollars(1),
    });
  }
  for (let i = 0; i < 3; i += 1) {
    const hunkId = `h-catch-${String(i)}`;
    const cleanId = `h-clean-${String(i)}`;
    interactionEvents.push(
      { type: "BugCaught", hunkId, bugType: "off_by_one", source: "review", xpEarned: xp(15) },
      { type: "ReviewCompletedClean", hunkId: cleanId, xpEarned: xp(4) },
    );
  }
  interactionEvents.push({
    type: "IncidentTriggered",
    incidentId: "inc-1",
    bugType: "stub",
    severity: "major",
    errorCode: "ERR_NOT_IMPLEMENTED",
  });
  recorder.recordDomainEvents(interactionEvents, stateAtTime(base, 600, 18), 600_000);
  recorder.syncActivityTime(600, 18);

  return recorder.exportPlaytestLogJson({
    appVersion: "0.1.0",
    seed: 101,
    act: 1,
    exportedAtMs: 1_765_930_000_000,
    target: "web",
  });
}

describe("Act 1 human-speed balance simulator", () => {
  it(
    "is strictly deterministic for identical seeds and diverges across different seeds",
    () => {
      const carefulA = runSingleSimulation(101, CAREFUL_BOT_CONFIG);
      const carefulB = runSingleSimulation(101, CAREFUL_BOT_CONFIG);
      const carefulOther = runSingleSimulation(202, CAREFUL_BOT_CONFIG);

      expect(carefulA).toEqual(carefulB);
      expect(carefulA.completedAct1).toBe(true);
      expect(carefulA.storyTicketsShipped).toBe(20);
      expect(carefulA.completionTimeSec).not.toBe(carefulOther.completionTimeSec);

      const yoloA = runSingleSimulation(101, YOLO_BOT_CONFIG);
      const yoloB = runSingleSimulation(101, YOLO_BOT_CONFIG);
      expect(yoloA).toEqual(yoloB);
      expect(yoloA.swipeRatio).toBeGreaterThan(0.9);
      expect(carefulA.reviewRatio).toBeGreaterThan(0.7);
      expect(carefulA.reviewTapsPerMinAfter5m).toBeLessThanOrEqual(35);
      expect(carefulA.firstHunkAutomationSec).not.toBeNull();
      expect(carefulA.firstHunkAutomationSec ?? 999).toBeLessThanOrEqual(240);
    },
    SIM_TEST_TIMEOUT_MS,
  );

  it(
    "matches golden summary invariants, passes all docs/targets.md checks, and round-trips real PlaytestLogExport JSON",
    () => {
      const suite = runMultiSeedSuite(DEFAULT_SIM_SEEDS, "test-golden");
      const checks = evaluateSuiteTargets(suite);
      const failed = checks.filter((item) => !item.passed);

      expect(failed).toEqual([]);
      expect(checks.length).toBe(29);
      expect(suite.careful.allCompleted).toBe(true);
      expect(suite.yolo.allCompleted).toBe(true);
      expect(suite.careful.allHadAct1Incident).toBe(true);
      expect(suite.yolo.allHadAct1Incident).toBe(true);

      // Golden snapshot check for seed 101 so unintended balance drift surfaces immediately in diff.
      const careful101 = suite.careful.runs[0];
      const yolo101 = suite.yolo.runs[0];
      expect(careful101).toBeDefined();
      expect(yolo101).toBeDefined();
      expect(Math.round(careful101?.completionTimeSec ?? 0)).toBe(801);
      expect(Math.round(yolo101?.completionTimeSec ?? 0)).toBe(868);
      expect(careful101?.incidentCount).toBe(1);
      expect(yolo101?.incidentCount).toBe(1);
      expect(careful101?.firstIncidentSec).toBeCloseTo(352.2, 1);
      expect(yolo101?.firstIncidentSec).toBeCloseTo(212.6, 1);
      expect(suite.careful.reviewTapsPerMinAfter5m.mean).toBeLessThanOrEqual(35);
      expect(suite.yoloToCarefulIncidentRatio).toBeGreaterThanOrEqual(2.0);
      expect(suite.yoloToCarefulIncidentRatio).toBeLessThanOrEqual(4.0);
      expect(suite.parityDiffPct).toBeLessThanOrEqual(15.0);

      // End-to-end round-trip: createPlaytestLog -> recordDomainEvents -> exportPlaytestLogJson -> parsePlaytestLog -> comparePlaytestToSuite.
      const exportedJson = buildRealPlaytestExportJson(yolo101?.ticketShipTimesSec ?? []);
      const parsedJson: unknown = JSON.parse(exportedJson);
      const parsed = parsePlaytestLog(parsedJson);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;

      expect(parsed.value.seed).toBe(101);
      expect(parsed.value.firstPurchaseSec).toBeCloseTo(4.5, 2);
      expect(parsed.value.buyTimestampsSec).toHaveLength(8);
      expect(parsed.value.ticketShipTimesSec).toHaveLength(8);
      expect(parsed.value.hunksAccepted).toBe(100);
      expect(parsed.value.hunksReviewed).toBe(6);
      expect(parsed.value.incidentCount).toBe(1);
      expect(parsed.value.firstIncidentSec).toBe(600);

      const singleSeedSuite = {
        ...suite,
        seeds: [101],
        careful: { ...suite.careful, runs: careful101 ? [careful101] : [] },
        yolo: { ...suite.yolo, runs: yolo101 ? [yolo101] : [] },
      };
      const comparison = comparePlaytestToSuite(parsed.value, singleSeedSuite);
      expect(comparison.closestPersonality).toBe("yolo");
      expect(comparison.playerSwipeRatio).toBeCloseTo(0.94, 2);
      expect(comparison.playerDeadTimePct).toBeCloseTo(3.0, 1);
      expect(comparison.comparedTicketsCount).toBe(8);
      expect(comparison.humanSpeedFactorVsYolo).toBeCloseTo(1.25, 2);
      expect(comparison.humanSpeedFactorClosest).toBeCloseTo(1.25, 2);
      expect(comparison.markdown).toContain("Playtest vs. Act 1 Sim Baselines");
      expect(comparison.markdown).toContain("1.25x");
    },
    SIM_TEST_TIMEOUT_MS,
  );

  it("rejects malformed PlaytestLogExport payloads cleanly without throwing", () => {
    const meta = { appVersion: "0.1.0", seed: 101, act: 1, exportedAtMs: 0 };
    const badActive = {
      version: 1,
      meta,
      summary: {
        activeTimeSec: -5,
        deadTimeSec: 0,
        swipeCount: 10,
        reviewCount: 2,
        firstBuySec: 4,
        firstShipSec: 20,
      },
      entries: [],
    };
    const badEntries = {
      version: 1,
      meta,
      summary: {
        activeTimeSec: 10,
        deadTimeSec: 0,
        swipeCount: 1,
        reviewCount: 0,
        firstBuySec: null,
        firstShipSec: null,
      },
      entries: "not-an-array",
    };
    expect(parsePlaytestLog(null).ok).toBe(false);
    expect(parsePlaytestLog({ version: 1 }).ok).toBe(false);
    expect(parsePlaytestLog(badActive).ok).toBe(false);
    expect(parsePlaytestLog(badEntries).ok).toBe(false);
  });
});

describe("Full V1 3-act human-speed campaign simulator", () => {
  it(
    "is strictly deterministic and clears Acts 1-3, layoffs, Job Hop, all bosses, and both endings",
    () => {
      const carefulA = runSingleCampaignSimulation(
        101,
        CAMPAIGN_PROFILES.careful.config,
        CAMPAIGN_PROFILES.careful.extras,
      );
      const carefulB = runSingleCampaignSimulation(
        101,
        CAMPAIGN_PROFILES.careful.config,
        CAMPAIGN_PROFILES.careful.extras,
      );
      expect(carefulA).toEqual(carefulB);
      expect(carefulA.completedCampaign).toBe(true);
      expect(carefulA.reachedAct2).toBe(true);
      expect(carefulA.layoffsTriggered).toBe(true);
      expect(carefulA.jobHopped).toBe(true);
      expect(carefulA.allRequiredBossesDefeated).toBe(true);
      expect(carefulA.bossFailures).toBe(0);
      expect(carefulA.endingId).toBe("ending_review_true");

      const yolo = runSingleCampaignSimulation(
        101,
        CAMPAIGN_PROFILES.yolo.config,
        CAMPAIGN_PROFILES.yolo.extras,
      );
      expect(yolo.completedCampaign).toBe(true);
      expect(yolo.allRequiredBossesDefeated).toBe(true);
      expect(yolo.bossFailures).toBe(0);
      expect(yolo.endingId).toBe("ending_lgtm_chaos");
      expect(yolo.yoloHunksAccepted).toBeGreaterThanOrEqual(100);
    },
    SIM_TEST_TIMEOUT_MS,
  );

  it(
    "passes all 30 Full V1 3-act + 3 Endless V9 targets on unseen holdout seeds [606, 707, 808]",
    () => {
      const holdoutRun = runCampaignSuiteWithFinals(HOLDOUT_SIM_SEEDS, "test-holdout");
      const checks = evaluateCampaignTargets(holdoutRun.suite);
      expect(checks).toHaveLength(30);
      expect(checks.filter((item) => !item.passed)).toEqual([]);
      expect(holdoutRun.suite.totalParityDiffPct).toBeLessThanOrEqual(15.0);
      expect(holdoutRun.suite.careful.act3EscalationsPerMin.mean).toBeGreaterThanOrEqual(2.0);
      expect(holdoutRun.suite.careful.act3EscalationsPerMin.mean).toBeLessThanOrEqual(5.0);

      const endless = runEndlessSuiteFromFinals(holdoutRun.yoloFinals, "test-holdout-endless");
      const endlessChecks = evaluateEndlessTargets(endless);
      expect(endlessChecks).toHaveLength(3);
      expect(endlessChecks.filter((item) => !item.passed)).toEqual([]);
      expect(endless.allSeedsMetVariety).toBe(true);
      expect(endless.totalNonSTierResolutions).toBeGreaterThanOrEqual(1);
    },
    SIM_TEST_TIMEOUT_MS,
  );
});
