import { describe, expect, it } from "vitest";
import { getStoryTicketsForAct } from "../content/catalog";
import { getModelBenchmark, MODEL_BENCHMARKS } from "../content/v6/benchmarks";
import type { EditorHunk } from "../domain-types";
import { effectiveAutopilotCashMult, effectiveAutopilotSpeedMult } from "../formulas-v6";
import { getOrgLanesSnapshot, getSwarmLanesSnapshot } from "../selectors/swarm-selectors";
import {
  selectAutopilotView,
  selectComboView,
  selectEraState,
  selectQuirkCuesView,
  selectRewriteView,
  selectRiskPolicyView,
  selectStanceView,
  selectStickersView,
  selectSurgeView,
  selectTechDebtView,
  selectVibeCheckView,
} from "../selectors/v6-selectors";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { ratio, seconds, tokens } from "../units";

function makePendingHunk(id: string, laneIndex = 0, withBug = false): EditorHunk {
  return {
    id,
    ticketId: "t-01-blue-button",
    templateId: "tpl-1",
    filePath: "src/feature.ts",
    lines: [
      {
        lineNumber: 1,
        kind: "add",
        text: withBug ? "return null;" : "return ok;",
        fixedKind: "add",
        fixedText: "return ok;",
      },
    ],
    bug: withBug
      ? { id: `bug-${id}`, bugType: "stub", severity: "minor", lineIndex: 0, tell: "stub" }
      : null,
    streamProgress: ratio(1),
    status: "pending",
    reviewedByPlayer: false,
    laneIndex,
    createdAtSec: seconds(0),
  };
}

describe("P2 Era Core Controls, Org Conflict Lanes, Benchmarks, and Unified Selectors", () => {
  it("returns clean inert selector defaults at Act 1 second 0", () => {
    const s0 = createInitialState(1);
    expect(selectComboView(s0).visible).toBe(false);
    expect(selectVibeCheckView(s0).unlocked).toBe(false);
    expect(selectSurgeView(s0)).toBeNull();
    expect(selectStanceView(s0).unlocked).toBe(false);
    expect(selectTechDebtView(s0).visible).toBe(false);
    expect(selectRewriteView(s0)).toBeNull();
    expect(selectStickersView(s0).visible).toBe(false);
    expect(selectAutopilotView(s0).phase).toBe("locked");
    expect(selectRiskPolicyView(s0).unlocked).toBe(false);
    expect(selectQuirkCuesView(s0).critPrimed).toBe(false);
    expect(selectEraState(s0).era).toBe("junior");
  });

  it("offers late-Act-2 60s Autopilot, gates multipliers while paused, and completes cleanly", () => {
    const base = createInitialState(12);
    const act2StoryIds = getStoryTicketsForAct(2)
      .slice(0, 14)
      .map((t) => t.id);
    const lateAct2: GameState = {
      ...base,
      clock: { ...base.clock, act: 2, careerLevel: "mid", elapsedSec: seconds(800) },
      sprint: { ...base.sprint, shippedTicketIds: act2StoryIds },
      stats: { ...base.stats, ticketsShipped: 34, careerTicketsShipped: 34 },
      tutorial: { ...base.tutorial, introCompleted: true, firstIncidentScripted: true },
      upgrades: { ...base.upgrades, tools: { yolo_mode_unlock: 1 } },
      currencies: { ...base.currencies, tokens: tokens(60) },
      editor: { ...base.editor, hunks: [makePendingHunk("h-ap")] },
    };

    const offered = step(lateAct2, { type: "Tick", dt: seconds(0.1) });
    expect(offered.events.some((e) => e.type === "AutopilotOffered")).toBe(true);
    expect(selectAutopilotView(offered.state).canStart).toBe(true);

    // Selector & command parity when a Job Hop offer or pending Vibe Check blocks Autopilot.
    const withJobHop: GameState = {
      ...offered.state,
      jobHopOffer: {
        fromAct: 2,
        toAct: 3,
        offeredAtSec: seconds(800),
        perkChoices: ["signing_bonus"],
      },
    };
    expect(selectAutopilotView(withJobHop).canStart).toBe(false);
    expect(step(withJobHop, { type: "StartAutopilot" }).events[0]?.type).toBe("CommandRejected");

    const started = step(offered.state, { type: "StartAutopilot" });
    expect(started.events.some((e) => e.type === "AutopilotStarted")).toBe(true);
    expect(effectiveAutopilotCashMult(started.state)).toBe(2);
    expect(effectiveAutopilotSpeedMult(started.state)).toBe(1.5);

    // Paused by an active boss: multipliers drop back to 1.0 immediately.
    const pausedByBoss: GameState = {
      ...started.state,
      boss: {
        bossId: "act2_the_audit",
        act: 2,
        minigameKind: "audit_secret_hunt",
        startedAtSec: seconds(805),
        remainingSec: seconds(20),
        durationSec: seconds(30),
        stage: 1,
        totalStages: 1,
        progress: 0,
        target: 5,
        awaitFinaleChoice: false,
      },
    };
    expect(effectiveAutopilotCashMult(pausedByBoss)).toBe(1);
    expect(effectiveAutopilotSpeedMult(pausedByBoss)).toBe(1);

    const cancelled = step(started.state, { type: "CancelAutopilot" });
    expect(
      cancelled.events.some((e) => e.type === "AutopilotEnded" && e.outcome === "cancelled"),
    ).toBe(true);

    const finished = step(started.state, { type: "Tick", dt: seconds(61) });
    expect(
      finished.events.some((e) => e.type === "AutopilotEnded" && e.outcome === "brilliant"),
    ).toBe(true);
    expect(finished.state.v6.stickers.owned).toContain("hands-off");
  });

  it("supports Act 3 Risk Policy (careful/balanced/yolo), takeover guards, Rewrite parity, conflict lanes, and Benchmarks", () => {
    const base = createInitialState(29);
    const act3: GameState = {
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior", elapsedSec: seconds(1500) },
      model: { ...base.model, activeModelId: "quill-swarm" },
      tutorial: { ...base.tutorial, introCompleted: true, firstIncidentScripted: true },
      swarmLaneCount: 4,
      upgrades: { ...base.upgrades, tools: { yolo_mode_unlock: 1 } },
      editor: {
        ...base.editor,
        hunks: [makePendingHunk("h-1", 0, true), makePendingHunk("h-2", 1, false)],
      },
      mergeConflict: {
        id: "mc-7",
        laneA: 0,
        laneB: 2,
        filePath: "src/swarm.ts",
        oursSnippet: "const a = 1;",
        theirsSnippet: "const a = 2;",
        correctSide: "ours",
        hint: "Use 1",
        contextBefore: ["a", "b"],
        contextAfter: ["c", "d"],
        createdAtSec: seconds(1500),
        remainingSec: seconds(12),
        durationSec: seconds(15),
      },
    };

    expect(selectEraState(act3).era).toBe("org");
    const orgLanes = getOrgLanesSnapshot(act3);
    expect(orgLanes[0]?.status).toBe("conflict");
    expect(orgLanes[2]?.status).toBe("conflict");
    expect(orgLanes[1]?.status).not.toBe("conflict");
    expect(getSwarmLanesSnapshot(act3)[0]?.hasConflict).toBe(true);

    // YoloSweep rejects during an active merge conflict takeover.
    expect(step(act3, { type: "YoloSweep" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "YoloSweep",
      reason: "v6_busy",
    });

    // Rewrite selector & command stay in parity when blocked by pending Vibe Check or conflict.
    const debtFullConflict: GameState = {
      ...act3,
      v6: { ...act3.v6, debt: { level01: ratio(1), rewriteStacks: 0, rewriteAnnounced: true } },
    };
    expect(selectTechDebtView(debtFullConflict).canRewrite).toBe(false);
    expect(step(debtFullConflict, { type: "StartRewrite" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "StartRewrite",
      reason: "v6_busy",
    });

    // Balanced risk policy actively rolls 50% auto-review / 50% LGTM over Swarm pending hunks.
    const manyBuggy = Array.from({ length: 12 }, (_, i) =>
      makePendingHunk(`hb-${String(i)}`, i % 4, true),
    );
    const balancedState: GameState = {
      ...act3,
      mergeConflict: null,
      editor: { ...act3.editor, hunks: manyBuggy },
    };
    const tickedBalanced = step(balancedState, { type: "Tick", dt: seconds(0.2) });
    const caughtInBalanced = tickedBalanced.events.filter((e) => e.type === "BugCaught").length;
    const lgtmInBalanced = tickedBalanced.events.filter(
      (e) => e.type === "HunkAccepted" && e.viaLgtm,
    ).length;
    expect(caughtInBalanced).toBeGreaterThan(0);
    expect(lgtmInBalanced).toBeGreaterThan(0);

    // Careful policy catches every pending bug.
    const careful = step(act3, { type: "SetRiskPolicy", policy: "careful" });
    expect(selectRiskPolicyView(careful.state).current).toBe("careful");
    const tickedCareful = step(
      { ...careful.state, mergeConflict: null },
      { type: "Tick", dt: seconds(0.2) },
    );
    expect(tickedCareful.events.some((e) => e.type === "BugCaught")).toBe(true);

    // YoloSweep works cleanly when no takeover blocks.
    const swept = step({ ...act3, mergeConflict: null }, { type: "YoloSweep" });
    expect(swept.events.find((e) => e.type === "YoloSwept")).toEqual({
      type: "YoloSwept",
      count: 2,
      bugsSlipped: 1,
    });

    expect(MODEL_BENCHMARKS).toHaveLength(4);
    expect(getModelBenchmark("quill-chat")?.bars.some((b) => b.breaksOut)).toBe(true);
    expect(getModelBenchmark("quill-3-reasoning")?.bars.some((b) => b.breaksOut)).toBe(true);
    expect(getModelBenchmark("tab-complete")).toBeNull();

    // Ending screen shows "finale", but once Endless Mode is active, era returns to "org".
    const baseEnding = {
      chosenEndingId: "ending_review_true",
      unlockedEndingIds: ["ending_review_true"],
      endlessUnlocked: true,
      endlessActive: false,
      reachedAtSec: seconds(2500),
    } as const;
    const endingScreen: GameState = { ...act3, ending: baseEnding };
    expect(selectEraState(endingScreen).era).toBe("finale");
    expect(selectEraState(endingScreen).isFinale).toBe(true);

    const endlessActive: GameState = {
      ...act3,
      ending: { ...baseEnding, endlessActive: true },
    };
    expect(selectEraState(endlessActive).era).toBe("org");
    expect(selectEraState(endlessActive).isFinale).toBe(false);
  });
});
