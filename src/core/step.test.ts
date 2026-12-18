import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Command } from "./commands";
import { ACT1_UPGRADES } from "./content/upgrades";
import { createInitialState, DAY_DURATION_SEC } from "./state";
import type { GameState } from "./state";
import { step } from "./step";
import { seconds, tokens } from "./units";

function assertFiniteNonNegativeCurrencies(state: GameState): void {
  const values: readonly number[] = [
    state.currencies.dollars,
    state.currencies.tokens,
    state.currencies.tokenCap,
    state.currencies.tokenRefillPerSec,
    state.currencies.xp,
    state.currencies.lessons,
    state.product.users,
    state.product.arr,
    state.product.dollarsPerSec,
  ];
  for (const value of values) {
    expect(Number.isFinite(value)).toBe(true);
    expect(value).toBeGreaterThanOrEqual(0);
  }
  expect(state.currencies.tokens).toBeLessThanOrEqual(state.currencies.tokenCap + 1e-9);
}

function buildRandomCommand(state: GameState, tag: number): Command {
  const hunk = state.editor.hunks[0];
  const pr = state.pipeline.pullRequests[0];
  const queued = state.reviewQueue[0];
  const upgrade = ACT1_UPGRADES[tag % ACT1_UPGRADES.length];

  switch (tag % 19) {
    case 0:
      return { type: "Tick", dt: seconds(0.5 + (tag % 5)) };
    case 1:
      return { type: "Prompt" };
    case 2:
      return { type: "AcceptHunk", hunkId: hunk?.id ?? "hunk-missing" };
    case 3:
      return { type: "StartReviewHunk", hunkId: hunk?.id ?? "hunk-missing" };
    case 4:
      return { type: "ReviewTapLine", hunkId: hunk?.id ?? "hunk-missing", lineIndex: 0 };
    case 5:
      return { type: "ReviewMarkClean", hunkId: hunk?.id ?? "hunk-missing" };
    case 6:
      return { type: "SkimHunk", hunkId: hunk?.id ?? "hunk-missing" };
    case 7:
      return { type: "ReviewQueuedHunk", itemId: queued?.id ?? "q-missing", lineIndex: null };
    case 8:
      return { type: "CommitHunks" };
    case 9:
      return { type: "OpenPullRequest" };
    case 10:
      return { type: "ManualAdvancePr", prId: pr?.id ?? "pr-missing" };
    case 11:
      return { type: "FixBouncedPr", prId: pr?.id ?? "pr-missing" };
    case 12:
      return {
        type: "BuyUpgrade",
        category: upgrade?.category ?? "tools",
        upgradeId: upgrade?.id ?? "context_boost",
      };
    case 13:
      return { type: "BuyAllAffordable", category: "tools" };
    case 14:
      return { type: "TriggerFlowState" };
    case 15:
      return { type: "TapGoldenPrompt" };
    case 16:
      return { type: "IncidentTapLogLine", lineIndex: tag % 12 };
    case 17:
      return { type: "ReviewStepLine", hunkId: hunk?.id ?? "hunk-missing" };
    default:
      return {
        type: "IncidentChooseResolution",
        resolution: tag % 2 === 0 ? "rollback" : "hotfix",
      };
  }
}

describe("core step() end-to-end and fast-check invariants", () => {
  it("advances clock, wraps dayTimeSec, and tracks deadTimeSec vs activeTimeSec on Tick", () => {
    const initial = createInitialState(7);
    const result = step(initial, { type: "Tick", dt: seconds(400) });

    expect(result.state.clock.elapsedSec).toBe(400);
    expect(result.state.clock.dayTimeSec).toBe(400 % DAY_DURATION_SEC);
    expect(result.state.clock.tickCount).toBe(1);
    expect(result.state.stats.activeTimeSec).toBe(400);
    expect(result.state.stats.deadTimeSec).toBe(0);

    const dry = { ...result.state, currencies: { ...result.state.currencies, tokens: tokens(0) } };
    const deadTick = step(dry, { type: "Tick", dt: seconds(0.5) });
    expect(deadTick.state.stats.deadTimeSec).toBe(0.5);
  });

  it("rejects non-positive Tick deltas without mutating state", () => {
    const initial = createInitialState(7);
    for (const badDt of [seconds(0), seconds(-1)]) {
      const res = step(initial, { type: "Tick", dt: badDt });
      expect(res.state).toBe(initial);
      expect(res.events).toEqual([
        { type: "CommandRejected", commandType: "Tick", reason: "invalid_dt" },
      ]);
    }
  });

  it("updates gameplay settings and tutorial tips immutably", () => {
    const initial = createInitialState(11);
    const enabled = step(initial, {
      type: "UpdateSetting",
      patch: { key: "easyMode", value: true },
    });
    expect(enabled.events).toEqual([{ type: "SettingUpdated", key: "easyMode" }]);
    expect(enabled.state.settings).toEqual({ easyMode: true });

    const tipped = step(enabled.state, { type: "DismissTip", tipId: "ghost-swipe" });
    expect(tipped.state.tutorial.dismissedTips).toEqual(["ghost-swipe"]);
    expect(tipped.events).toEqual([{ type: "TipDismissed", tipId: "ghost-swipe" }]);

    const dupTip = step(tipped.state, { type: "DismissTip", tipId: "ghost-swipe" });
    expect(dupTip.state).toBe(tipped.state);
    expect(dupTip.events).toEqual([]);
  });

  it("preserves non-negative finite currencies, determinism, and JSON round-trip across random command sequences", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100_000 }),
        fc.array(fc.integer({ min: 0, max: 1000 }), { minLength: 10, maxLength: 60 }),
        (seed, tags) => {
          let stateA = createInitialState(seed);
          let stateB = createInitialState(seed);

          for (const tag of tags) {
            const cmdA = buildRandomCommand(stateA, tag);
            const cmdB = buildRandomCommand(stateB, tag);
            const resA = step(stateA, cmdA);
            const resB = step(stateB, cmdB);
            expect(resA).toEqual(resB);
            assertFiniteNonNegativeCurrencies(resA.state);
            stateA = resA.state;
            stateB = resB.state;
          }

          const roundTripped: unknown = JSON.parse(JSON.stringify(stateA));
          expect(roundTripped).toEqual(stateA);
        },
      ),
      { numRuns: 40 },
    );
  });
});
