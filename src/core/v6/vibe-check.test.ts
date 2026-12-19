import { describe, expect, it } from "vitest";
import { getStoryTicketsForAct } from "../content/catalog";
import { V6_REEL_DURATION_MS } from "../content/v6/tuning-v6";
import type { PullRequest } from "../domain-types";
import { vibeCheckOdds } from "../formulas-v6";
import { maybePromoteAct1ToAct2 } from "../progression/acts";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { dollars, seconds, xp } from "../units";

function makeInFlightPr(
  id = "pr-1",
  stage: PullRequest["stage"] = "ci",
  ticketId = "t-01-blue-button",
  stageRemainingSec = 10,
): PullRequest {
  return {
    id,
    ticketId,
    commitHashes: ["abc1234"],
    stage,
    stageDurationSec: seconds(12),
    stageRemainingSec: seconds(stageRemainingSec),
    status: "active",
    ciChecksPassed: 1,
    ciChecksTotal: 3,
    bugs: [],
    reviewer: "priya",
    bounce: null,
  };
}

function makeAct2VibeState(seed = 101, pr: PullRequest = makeInFlightPr()): GameState {
  const base = createInitialState(seed);
  const act2StoryIds = getStoryTicketsForAct(2)
    .slice(0, 3)
    .map((t) => t.id);
  return {
    ...base,
    clock: { ...base.clock, act: 2, careerLevel: "mid", elapsedSec: seconds(500) },
    product: { ...base.product, dollarsPerSec: dollars(20) },
    sprint: { ...base.sprint, shippedTicketIds: act2StoryIds },
    pipeline: { ...base.pipeline, pullRequests: [pr] },
    stats: { ...base.stats, ticketsShipped: 23, careerTicketsShipped: 23 },
    tutorial: { ...base.tutorial, introCompleted: true, firstIncidentScripted: true },
    editor: { ...base.editor, comboCount: 15 },
  };
}

describe("P1-1 Vibe Check", () => {
  it("exports shared 1200ms reveal constant and shifts live odds with owned practices", () => {
    expect(V6_REEL_DURATION_MS).toBe(1200);
    const base = makeAct2VibeState();
    const baseOdds = vibeCheckOdds(base);
    expect(baseOdds.winPct + baseOdds.warnPct + baseOdds.firePct).toBe(100);

    const withPractices: GameState = {
      ...base,
      upgrades: {
        ...base.upgrades,
        practices: { coverage_gate: 1, lint_rules: 1, type_checking: 1 },
      },
    };
    const shifted = vibeCheckOdds(withPractices);
    expect(shifted.winPct).toBeGreaterThan(baseOdds.winPct);
    expect(shifted.firePct).toBeLessThan(baseOdds.firePct);
    expect(shifted.winPct + shifted.warnPct + shifted.firePct).toBe(100);
  });

  it("stays locked at Act 2 second 0 after real Act 1->2 promotion and unlocks only after Act 2 story ships", () => {
    const base = createInitialState(42);
    const act1Ids = getStoryTicketsForAct(1).map((t) => t.id);
    const readyForPromo: GameState = {
      ...base,
      currencies: { ...base.currencies, xp: xp(5000) },
      sprint: { ...base.sprint, shippedTicketIds: act1Ids },
      pipeline: { ...base.pipeline, pullRequests: [makeInFlightPr("pr-act2-0")] },
      upgrades: { ...base.upgrades, tools: { yolo_mode_unlock: 1 } },
      stats: { ...base.stats, ticketsShipped: 20, careerTicketsShipped: 20, lifetimeXp: xp(5000) },
    };
    const promoted = maybePromoteAct1ToAct2(readyForPromo).state;
    expect(promoted.clock.act).toBe(2);

    // At Act 2 second 0 (20 Act 1 ships, 0 Act 2 ships), BOTH Vibe Check & Autopilot stay locked.
    const vibeLocked = step(promoted, { type: "StartVibeCheck", prId: "pr-act2-0" });
    expect(vibeLocked.events[0]).toEqual({
      type: "CommandRejected",
      commandType: "StartVibeCheck",
      reason: "v6_locked",
    });
    const apTick = step(promoted, { type: "Tick", dt: seconds(0.1) });
    expect(apTick.state.v6.autopilot.phase).toBe("locked");

    // After 2 Act 2 story tickets ship, Vibe Check unlocks while Autopilot stays locked until 14.
    const act2Ids = getStoryTicketsForAct(2).map((t) => t.id);
    const after2Act2: GameState = {
      ...promoted,
      sprint: { ...promoted.sprint, shippedTicketIds: [...act1Ids, ...act2Ids.slice(0, 2)] },
    };
    expect(
      step(after2Act2, { type: "StartVibeCheck", prId: "pr-act2-0" }).events.some(
        (e) => e.type === "VibeCheckStarted",
      ),
    ).toBe(true);
    expect(step(after2Act2, { type: "Tick", dt: seconds(0.1) }).state.v6.autopilot.phase).toBe(
      "locked",
    );

    // After 14 Act 2 story tickets ship, Autopilot offers.
    const after14Act2: GameState = {
      ...promoted,
      sprint: { ...promoted.sprint, shippedTicketIds: [...act1Ids, ...act2Ids.slice(0, 14)] },
    };
    expect(step(after14Act2, { type: "Tick", dt: seconds(0.1) }).state.v6.autopilot.phase).toBe(
      "offered",
    );
  });

  it("freezes the target PR during the 1.2s roll and cancels cleanly if vanished or bounced", () => {
    const shortPr = makeInFlightPr("pr-short", "ci", "t-01-blue-button", 0.3);
    const s0 = makeAct2VibeState(11, shortPr);
    const started = step(s0, { type: "StartVibeCheck", prId: "pr-short" });
    expect(started.state.v6.vibe.pending?.prId).toBe("pr-short");

    // Halfway through (0.6s > 0.3s remaining), frozen PR has NOT advanced out of CI.
    const mid = step(started.state, { type: "Tick", dt: seconds(0.6) });
    expect(mid.state.pipeline.pullRequests[0]?.stage).toBe("ci");
    expect(mid.state.pipeline.pullRequests[0]?.stageRemainingSec).toBe(seconds(0.3));

    // If the PR vanished/already shipped before reveal, cancels cleanly with zero vibe payout & no reveal.
    const vanished: GameState = {
      ...mid.state,
      pipeline: { ...mid.state.pipeline, pullRequests: [] },
    };
    const afterVanish = step(vanished, { type: "Tick", dt: seconds(1.0) });
    expect(afterVanish.state.v6.vibe.pending).toBeNull();
    expect(afterVanish.events.some((e) => e.type === "VibeCheckRevealed")).toBe(false);
    expect(afterVanish.state.currencies.dollars).toBe(vanished.currencies.dollars);
    expect(afterVanish.state.v6.stats.vibeWins).toBe(0);
    expect(afterVanish.state.v6.stats.vibeWarns).toBe(0);
    expect(afterVanish.state.v6.stats.vibeFires).toBe(0);

    // If the PR bounced before reveal, cancels cleanly, stays bounced, and never ships.
    const bouncedPr: PullRequest = {
      ...shortPr,
      status: "bounced",
      bounce: { bugType: "stub", caughtBy: "ci", isFlaky: false },
    };
    const bouncedState: GameState = {
      ...mid.state,
      pipeline: { ...mid.state.pipeline, pullRequests: [bouncedPr] },
    };
    const afterBounce = step(bouncedState, { type: "Tick", dt: seconds(1.0) });
    expect(afterBounce.state.v6.vibe.pending).toBeNull();
    expect(afterBounce.events.some((e) => e.type === "VibeCheckRevealed")).toBe(false);
    expect(afterBounce.events.some((e) => e.type === "TicketShipped")).toBe(false);
    expect(afterBounce.state.pipeline.pullRequests[0]?.status).toBe("bounced");
    expect(afterBounce.state.currencies.dollars).toBe(bouncedState.currencies.dollars);
  });

  it("reveals after 1.2s and executes win, warn, and fire outcomes cleanly", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 80 && seen.size < 3; seed += 1) {
      const s0 = makeAct2VibeState(seed);
      const started = step(s0, { type: "StartVibeCheck", prId: "pr-1" });
      const outcome = started.state.v6.vibe.pending?.outcome;
      if (outcome === undefined || seen.has(outcome)) continue;
      seen.add(outcome);

      const mid = step(started.state, { type: "Tick", dt: seconds(0.5) });
      expect(mid.state.v6.vibe.pending).not.toBeNull();
      expect(mid.events.some((e) => e.type === "VibeCheckRevealed")).toBe(false);

      const done = step(mid.state, { type: "Tick", dt: seconds(0.8) });
      const revealed = done.events.find((e) => e.type === "VibeCheckRevealed");
      expect(revealed).toBeDefined();
      expect(done.state.v6.vibe.pending).toBeNull();

      if (outcome === "win" && revealed?.type === "VibeCheckRevealed") {
        expect(revealed.multiplier).toBe(3);
        expect(revealed.bonusDollars).toBeGreaterThan(0);
        expect(done.state.v6.vibe.winStreak).toBe(1);
        expect(done.events.some((e) => e.type === "TicketShipped")).toBe(true);
      }
      if (outcome === "warn" && revealed?.type === "VibeCheckRevealed") {
        expect(revealed.multiplier).toBe(1.5);
        expect(done.state.v6.debt.level01).toBeGreaterThan(0);
        expect(done.events.some((e) => e.type === "TicketShipped")).toBe(true);
      }
      if (outcome === "fire" && revealed?.type === "VibeCheckRevealed") {
        expect(revealed.multiplier).toBe(1);
        expect(done.state.v6.vibe.winStreak).toBe(0);
        expect(done.state.editor.comboCount).toBe(0);
        expect(done.events.some((e) => e.type === "IncidentTriggered")).toBe(true);
      }
    }
    expect(seen.size).toBe(3);
  });
});
