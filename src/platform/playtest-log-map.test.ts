import { describe, expect, it } from "vitest";
import type { DomainEvent } from "../core/events";
import { createInitialState } from "../core/state";
import { dollars, lessons, seconds, xp } from "../core/units";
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
});
