import { describe, expect, it } from "vitest";
import type { DomainEvent } from "../core/events";
import { createInitialState } from "../core/state";
import { arr, dollars, lessons, seconds, users, xp } from "../core/units";
import { createPlaytestLog } from "./playtest-log";

describe("playtest log V6 P0 telemetry mapping", () => {
  it("records bosses, layoffs, job hop offer, golden spawn/miss, review steps, combo, crit, one-shot, and jackpot", () => {
    const log = createPlaytestLog();
    const base = createInitialState(99);
    const state = {
      ...base,
      clock: { ...base.clock, elapsedSec: seconds(42) },
      stats: { ...base.stats, bestCombo: 25 },
    };
    const events: readonly DomainEvent[] = [
      { type: "BossStarted", bossId: "act2_the_audit", target: 5, durationSec: seconds(45) },
      {
        type: "BossCompleted",
        bossId: "act2_the_audit",
        victory: true,
        rewardDollars: dollars(500),
        rewardXp: xp(220),
        rewardLessons: lessons(5),
        collectibleId: "sticker_soc2_compliant_ish",
      },
      { type: "LayoffsTriggered" },
      { type: "JobHopOffered", fromAct: 2, toAct: 3 },
      { type: "GoldenPromptSpawned", eventId: "gp-10" },
      { type: "GoldenPromptMissed", eventId: "gp-10" },
      { type: "ReviewLineChecked", hunkId: "h-1", reviewedLines: 2, totalLines: 5 },
      { type: "ComboChanged", comboCount: 25, multiplier: 3.5, broken: false },
      {
        type: "HunkCritted",
        hunkId: "h-2",
        bonusDollars: dollars(120),
        creditGranted: 6,
        comboCount: 25,
      },
      { type: "OneShotLanded", hunkId: "h-3", creditGranted: 5, bonusDollars: dollars(90) },
      {
        type: "ShipJackpot",
        ticketId: "t2-01-ai-summary-button",
        multiplier: 5,
        bonusDollars: dollars(800),
      },
    ];
    log.recordDomainEvents(events, state, 5000);
    expect(log.getEntries().map((e) => e.kind)).toEqual([
      "boss_started",
      "boss_result",
      "layoffs_triggered",
      "job_hop_offered",
      "golden_prompt_spawned",
      "golden_prompt_missed",
      "review_steps",
      "combo_peak",
      "hunk_crit",
      "one_shot",
      "ship_jackpot",
    ]);
  });

  it("never drops combo_peak in multi-accept batches even when bestCombo advances past ComboChanged", () => {
    const log = createPlaytestLog();
    const base = createInitialState(100);
    const state = {
      ...base,
      clock: { ...base.clock, elapsedSec: seconds(50) },
      stats: { ...base.stats, bestCombo: 12 },
    };
    const batch: readonly DomainEvent[] = [
      { type: "ComboChanged", comboCount: 5, multiplier: 1.5, broken: false },
      { type: "ComboChanged", comboCount: 10, multiplier: 2.0, broken: false },
      { type: "ComboChanged", comboCount: 0, multiplier: 1.0, broken: true },
      { type: "ComboChanged", comboCount: 5, multiplier: 1.5, broken: false },
    ];
    log.recordDomainEvents(batch, state, 6000);
    const peaks = log.getEntries().filter((e) => e.kind === "combo_peak");
    expect(peaks.map((e) => e.detail?.["comboCount"])).toEqual([5, 10]);
  });

  it("coalesces bulk Buy Max upgrade purchases into 1 entry per upgrade with final level and count", () => {
    const log = createPlaytestLog();
    const base = createInitialState(101);
    const state = { ...base, clock: { ...base.clock, elapsedSec: seconds(120) } };
    const bulkEvents: DomainEvent[] = [];
    for (let i = 1; i <= 50; i += 1) {
      bulkEvents.push({
        type: "UpgradePurchased",
        category: "tools",
        upgradeId: "fast_stream",
        newLevel: i,
      });
      bulkEvents.push({
        type: "UpgradePurchased",
        category: "tools",
        upgradeId: "more_servers",
        newLevel: i,
      });
    }
    bulkEvents.push({
      type: "UpgradePurchased",
      category: "tools",
      upgradeId: "auto_commit",
      newLevel: 1,
    });

    log.recordDomainEvents(bulkEvents, state, 10_000);
    const entries = log.getEntries();
    expect(entries.map((e) => e.kind)).toEqual([
      "first_buy",
      "upgrade_bought",
      "upgrade_bought",
      "upgrade_bought",
    ]);
    const bought = entries.filter((e) => e.kind === "upgrade_bought");
    expect(bought.map((e) => e.detail)).toEqual([
      { category: "tools", upgradeId: "fast_stream", level: 50, count: 50 },
      { category: "tools", upgradeId: "more_servers", level: 50, count: 50 },
      { category: "tools", upgradeId: "auto_commit", level: 1 },
    ]);
  });

  it("coalesces rapid back-to-back session_start bursts while preserving distinct sessions", () => {
    const log = createPlaytestLog();
    log.record("session_start", 100, 10_000, { slot: 1, act: 3 });
    log.record("session_start", 101.5, 12_000, { slot: 1, act: 3 });
    log.record("session_start", 103, 14_000, { slot: 1, act: 3 });

    expect(log.getEntries()).toHaveLength(1);
    expect(log.getEntries()[0]).toEqual({
      tSec: 103,
      wallMs: 14_000,
      kind: "session_start",
      detail: { slot: 1, act: 3, reloads: 3 },
    });

    // After gameplay or >30s gap, a fresh session_start is recorded separately.
    log.record("session_start", 150, 60_000, { slot: 1, act: 3 });
    expect(log.getEntries()).toHaveLength(2);
    expect(log.getEntries()[1]?.detail).toEqual({ slot: 1, act: 3 });
  });

  it("debounces <2s session_start bursts even when gameplay events land in between", () => {
    const log = createPlaytestLog();
    log.record("session_start", 3500, 100_000, { slot: 1, act: 3 });
    log.record("ticket_shipped", 3500.6, 100_600, { ticketId: "t3-filler-1" });
    log.record("session_start", 3501.1, 101_100, { slot: 1, act: 3 });
    log.record("swipe_lgtm", 3501.4, 101_400, { hadBug: false });
    log.record("session_start", 3501.8, 101_800, { slot: 1, act: 3 });

    const starts = log.getEntries().filter((e) => e.kind === "session_start");
    expect(starts).toHaveLength(1);
    expect(starts[0]?.detail).toEqual({ slot: 1, act: 3, reloads: 3 });

    // Once >=2s elapses after the debounced session_start with gameplay in between, allow a new entry.
    log.record("session_start", 3505, 105_000, { slot: 1, act: 3 });
    expect(log.getEntries().filter((e) => e.kind === "session_start")).toHaveLength(2);
  });

  it("logs review_steps as per-step deltas so summing steps never double-counts running totals", () => {
    const log = createPlaytestLog();
    const base = createInitialState(102);
    const state = { ...base, clock: { ...base.clock, elapsedSec: seconds(30) } };

    log.recordDomainEvents(
      [
        { type: "ReviewLineChecked", hunkId: "h-step", reviewedLines: 1, totalLines: 5 },
        { type: "ReviewLineChecked", hunkId: "h-step", reviewedLines: 2, totalLines: 5 },
        { type: "ReviewLineChecked", hunkId: "h-step", reviewedLines: 4, totalLines: 5 },
        { type: "ReviewCompletedClean", hunkId: "h-step", xpEarned: xp(5) },
      ],
      state,
      7000,
    );

    const steps = log.getEntries().filter((e) => e.kind === "review_steps");
    expect(steps.map((e) => e.detail)).toEqual([
      { hunkId: "h-step", stepDelta: 1, totalLines: 5 },
      { hunkId: "h-step", stepDelta: 1, totalLines: 5 },
      { hunkId: "h-step", stepDelta: 2, totalLines: 5 },
    ]);
    const summed = steps.reduce((acc, e) => {
      const delta = e.detail?.["stepDelta"];
      return acc + (typeof delta === "number" ? delta : 0);
    }, 0);
    expect(summed).toBe(4);
  });

  it("resets per-run summary counters and milestones on a new run while keeping lifetime totals", () => {
    const log = createPlaytestLog();
    const base = createInitialState(11);
    const oldRunState = {
      ...base,
      clock: { ...base.clock, elapsedSec: seconds(350) },
      stats: { ...base.stats, activeTimeSec: seconds(340), deadTimeSec: seconds(10) },
    };

    log.recordDomainEvents(
      [
        {
          type: "HunkAccepted",
          hunkId: "h-old",
          viaLgtm: true,
          hadBug: false,
          bountyDollars: dollars(1),
        },
        { type: "ReviewCompletedClean", hunkId: "h-old-2", xpEarned: xp(5) },
        { type: "UpgradePurchased", category: "tools", upgradeId: "context_boost", newLevel: 1 },
        {
          type: "TicketShipped",
          ticketId: "t-01-blue-button",
          prId: "pr-1",
          usersGained: users(20),
          arrGained: arr(400),
          escapedBugCount: 0,
        },
      ],
      oldRunState,
      10_000,
    );
    expect(log.getSummary()).toMatchObject({
      swipeCount: 1,
      reviewCount: 1,
      lifetimeSwipeCount: 1,
      lifetimeReviewCount: 1,
      firstBuySec: 350,
      firstShipSec: 350,
    });

    log.record("session_start", 0, 20_000, { slot: 2, act: 1 });
    expect(log.getSummary()).toEqual({
      swipeCount: 0,
      reviewCount: 0,
      lifetimeSwipeCount: 1,
      lifetimeReviewCount: 1,
      deadTimeSec: 0,
      activeTimeSec: 0,
      firstBuySec: null,
      firstShipSec: null,
    });

    const freshRunState = {
      ...base,
      clock: { ...base.clock, elapsedSec: seconds(4.2) },
      stats: { ...base.stats, activeTimeSec: seconds(4.2), deadTimeSec: seconds(0) },
    };
    log.recordDomainEvents(
      [
        {
          type: "HunkAccepted",
          hunkId: "h-new",
          viaLgtm: true,
          hadBug: false,
          bountyDollars: dollars(1),
        },
        { type: "UpgradePurchased", category: "tools", upgradeId: "context_boost", newLevel: 1 },
      ],
      freshRunState,
      24_200,
    );
    expect(log.getSummary()).toEqual({
      swipeCount: 1,
      reviewCount: 0,
      lifetimeSwipeCount: 2,
      lifetimeReviewCount: 1,
      deadTimeSec: 0,
      activeTimeSec: 4.2,
      firstBuySec: 4.2,
      firstShipSec: null,
    });
  });
});
