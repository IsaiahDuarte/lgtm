import { describe, expect, it } from "vitest";
import type { DomainEvent } from "../core/events";
import { createInitialState } from "../core/state";
import { arr, dollars, lessons, seconds, users, xp } from "../core/units";
import { createPlaytestLog, PLAYTEST_LOG_VERSION } from "./playtest-log";
import { createMemoryStorage } from "./storage";
import type { StorageLike } from "./storage";

describe("local playtest telemetry log", () => {
  it("records domain events, derives first_buy/first_ship once, and tracks swipe/review/time stats", () => {
    const memory = createMemoryStorage();
    const log = createPlaytestLog({ storage: memory });
    const base = createInitialState(42);
    const state = {
      ...base,
      clock: { ...base.clock, elapsedSec: seconds(12.345) },
      stats: {
        ...base.stats,
        activeTimeSec: seconds(11.1),
        deadTimeSec: seconds(1.24),
      },
    };

    log.record("session_start", 0, 1000);
    const events: readonly DomainEvent[] = [
      {
        type: "HunkAccepted",
        hunkId: "h1",
        viaLgtm: true,
        hadBug: false,
        bountyDollars: dollars(1),
      },
      {
        type: "HunkAccepted",
        hunkId: "h2",
        viaLgtm: false,
        hadBug: false,
        bountyDollars: dollars(1),
      },
      {
        type: "BugCaught",
        hunkId: "h3",
        bugType: "null_check",
        source: "review",
        xpEarned: xp(15),
      },
      { type: "ReviewCompletedClean", hunkId: "h4", xpEarned: xp(5) },
      { type: "UpgradePurchased", category: "tools", upgradeId: "lines-1", newLevel: 1 },
      { type: "UpgradePurchased", category: "tools", upgradeId: "plus_plan", newLevel: 1 },
      {
        type: "TicketShipped",
        ticketId: "t-1",
        prId: "pr-1",
        usersGained: users(25),
        arrGained: arr(500),
        escapedBugCount: 0,
      },
      {
        type: "TicketShipped",
        ticketId: "t-2",
        prId: "pr-2",
        usersGained: users(30),
        arrGained: arr(600),
        escapedBugCount: 1,
      },
      {
        type: "IncidentTriggered",
        incidentId: "inc-1",
        bugType: "stub",
        severity: "minor",
        errorCode: "E500",
      },
      {
        type: "IncidentResolved",
        incidentId: "inc-1",
        resolution: "rollback",
        tier: "A",
        lessonsEarned: lessons(4),
        xpEarned: xp(20),
      },
      { type: "GoldenPromptActivated", eventId: "gp-1", durationSec: seconds(10) },
      { type: "FlowStateActivated", durationSec: seconds(12) },
      { type: "ActAdvanced", from: 1, to: 2, careerLevel: "mid" },
    ];
    log.recordDomainEvents(events, state, 2000);
    log.record("session_end", 12.35, 3000);

    const kinds = log.getEntries().map((e) => e.kind);
    expect(kinds).toEqual([
      "session_start",
      "swipe_lgtm",
      "review_catch",
      "review_clean",
      "first_buy",
      "upgrade_bought",
      "upgrade_bought",
      "first_ship",
      "ticket_shipped",
      "ticket_shipped",
      "incident_triggered",
      "incident_resolved",
      "golden_prompt_tapped",
      "flow_activated",
      "act_advanced",
      "session_end",
    ]);

    expect(log.getSummary()).toEqual({
      swipeCount: 1,
      reviewCount: 2,
      lifetimeSwipeCount: 1,
      lifetimeReviewCount: 2,
      deadTimeSec: 1.24,
      activeTimeSec: 11.1,
      firstBuySec: 12.35,
      firstShipSec: 12.35,
    });

    const exportedJson = log.exportPlaytestLogJson({
      appVersion: "0.1.0",
      seed: 42,
      act: 2,
      exportedAtMs: 5000,
      target: "web",
    });
    const parsed: unknown = JSON.parse(exportedJson);
    expect(parsed).toMatchObject({
      version: PLAYTEST_LOG_VERSION,
      meta: { appVersion: "0.1.0", seed: 42, act: 2, exportedAtMs: 5000, target: "web" },
      summary: {
        swipeCount: 1,
        reviewCount: 2,
        deadTimeSec: 1.24,
        activeTimeSec: 11.1,
      },
    });
    expect(memory.getItem("lgtm:playtest-log:v1")).not.toBeNull();
  });

  it("caps stored entries, clears cleanly, and ignores storage failures", () => {
    const failingStorage: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    const log = createPlaytestLog({ storage: failingStorage, maxEntries: 3 });

    log.record("session_start", 0, 10);
    log.record("swipe_lgtm", 1, 20);
    log.record("swipe_lgtm", 2, 30);
    log.record("review_clean", 3, 40);
    log.syncActivityTime(10, 2);

    expect(log.getEntries()).toHaveLength(3);
    expect(log.getEntries().map((e) => e.kind)).toEqual([
      "swipe_lgtm",
      "swipe_lgtm",
      "review_clean",
    ]);
    expect(log.getSummary().swipeCount).toBe(2);
    expect(log.getSummary().reviewCount).toBe(1);
    expect(log.getSummary().activeTimeSec).toBe(10);
    expect(log.getSummary().deadTimeSec).toBe(2);

    log.clear();
    expect(log.getEntries()).toEqual([]);
    expect(log.getSummary()).toEqual({
      swipeCount: 0,
      reviewCount: 0,
      lifetimeSwipeCount: 0,
      lifetimeReviewCount: 0,
      deadTimeSec: 0,
      activeTimeSec: 0,
      firstBuySec: null,
      firstShipSec: null,
    });
  });

  it("hydrates prior session history across reloads without duplicating first_buy/first_ship", () => {
    const memory = createMemoryStorage();
    const firstSession = createPlaytestLog({ storage: memory });
    const base = createInitialState(7);
    const state = {
      ...base,
      clock: { ...base.clock, elapsedSec: seconds(4.5) },
      stats: { ...base.stats, activeTimeSec: seconds(4.5), deadTimeSec: seconds(0.5) },
    };

    firstSession.recordDomainEvents(
      [
        {
          type: "HunkAccepted",
          hunkId: "h1",
          viaLgtm: true,
          hadBug: false,
          bountyDollars: dollars(1),
        },
        { type: "UpgradePurchased", category: "tools", upgradeId: "context_boost", newLevel: 1 },
        {
          type: "TicketShipped",
          ticketId: "t-01-blue-button",
          prId: "pr-1",
          usersGained: users(12),
          arrGained: arr(2400),
          escapedBugCount: 0,
        },
      ],
      state,
      1000,
    );

    const reloaded = createPlaytestLog({ storage: memory });
    expect(reloaded.getSummary()).toEqual({
      swipeCount: 1,
      reviewCount: 0,
      lifetimeSwipeCount: 1,
      lifetimeReviewCount: 0,
      deadTimeSec: 0.5,
      activeTimeSec: 4.5,
      firstBuySec: 4.5,
      firstShipSec: 4.5,
    });

    reloaded.recordDomainEvents(
      [
        { type: "UpgradePurchased", category: "tools", upgradeId: "plus_plan", newLevel: 1 },
        {
          type: "TicketShipped",
          ticketId: "t-02-less-blue",
          prId: "pr-2",
          usersGained: users(15),
          arrGained: arr(2600),
          escapedBugCount: 0,
        },
      ],
      { ...state, clock: { ...state.clock, elapsedSec: seconds(20) } },
      2000,
    );

    const kinds = reloaded.getEntries().map((e) => e.kind);
    expect(kinds.filter((k) => k === "first_buy")).toHaveLength(1);
    expect(kinds.filter((k) => k === "first_ship")).toHaveLength(1);
    expect(reloaded.getSummary().firstBuySec).toBe(4.5);
    expect(reloaded.getSummary().firstShipSec).toBe(4.5);

    memory.setItem("lgtm:playtest-log:v1", "{corrupt");
    const fallback = createPlaytestLog({ storage: memory });
    expect(fallback.getEntries()).toEqual([]);
  });

  it("avoids writing to storage on empty or non-playtest domain event batches", () => {
    let writeCount = 0;
    const base = createMemoryStorage();
    const spyStorage: StorageLike = {
      getItem: (key) => base.getItem(key),
      setItem(key, value) {
        writeCount += 1;
        base.setItem(key, value);
      },
      removeItem: (key) => {
        base.removeItem(key);
      },
    };
    const log = createPlaytestLog({ storage: spyStorage });
    const state = {
      ...createInitialState(1),
      stats: {
        ...createInitialState(1).stats,
        activeTimeSec: seconds(9.5),
        deadTimeSec: seconds(1),
      },
    };

    log.recordDomainEvents([], state, 1000);
    log.recordDomainEvents(
      [{ type: "HunkStreamed", hunkId: "h1", ticketId: "t-01-blue-button", lineCount: 1 }],
      state,
      1100,
    );
    expect(writeCount).toBe(0);
    expect(log.getSummary().activeTimeSec).toBe(9.5);
    expect(log.getSummary().deadTimeSec).toBe(1);

    log.exportPlaytestLogJson({ appVersion: "0.1.0", seed: 1, act: 1, exportedAtMs: 1200 });
    expect(writeCount).toBe(1);
  });
});
