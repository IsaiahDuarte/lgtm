import { describe, expect, it } from "vitest";
import {
  computeSustainedHunksPerSec,
  effectiveAutoPromptIntervalSec,
  effectiveSwarmLaneCount,
} from "../formulas-v1";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { hunkCount, ratio, seconds, tokens } from "../units";

describe("interactive merge conflicts, ambient keyboard cat, and sustained throughput", () => {
  it("handles wrong merge conflict pick by injecting a bug into an active hunk or pendingPrBugs", () => {
    const base = createInitialState(61);
    expect(step(base, { type: "ResolveMergeConflict", choice: "ours" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "ResolveMergeConflict",
      reason: "not_found",
    });

    const withHunkConflict: GameState = {
      ...base,
      editor: {
        ...base.editor,
        hunks: [
          {
            id: "h-lane-0",
            laneIndex: 0,
            ticketId: "t-01-button-blue",
            templateId: "ht-1",
            filePath: "src/api/auth.ts",
            lines: [{ lineNumber: 1, kind: "add", text: "const ok = true;" }],
            status: "pending",
            streamProgress: ratio(1),
            bug: null,
            reviewedByPlayer: false,
            createdAtSec: seconds(1),
          },
        ],
      },
      mergeConflict: {
        id: "mc-1",
        laneA: 0,
        laneB: 1,
        filePath: "src/api/auth.ts",
        oursSnippet: "if (!session?.userId) return res.status(401).end();",
        theirsSnippet: "if (!session) return next();",
        correctSide: "ours",
        createdAtSec: seconds(5),
        remainingSec: seconds(15),
        durationSec: seconds(15),
      },
    };

    // While mergeConflict is active, tickEvents does not spawn warnings and YOLO pauses
    const paused = step(
      {
        ...withHunkConflict,
        events: { ...withHunkConflict.events, nextGoldenPromptAtSec: seconds(0) },
        upgrades: {
          ...withHunkConflict.upgrades,
          toggles: { yoloMode: true, fridayDeploys: false },
        },
      },
      { type: "Tick", dt: seconds(1) },
    );
    expect(paused.state.events.pendingWarning).toBeNull();
    expect(paused.state.stats.yoloHunksAccepted).toBe(0);

    // Wrong pick injects a bug into the active hunk without granting XP
    const wrongHunk = step(withHunkConflict, { type: "ResolveMergeConflict", choice: "theirs" });
    expect(wrongHunk.state.mergeConflict).toBeNull();
    expect(wrongHunk.state.editor.hunks[0]?.bug?.bugType).toBe("agent_wandered");
    expect(wrongHunk.state.stats.mergeConflictsResolved).toBe(0);

    // Wrong pick with no clean active hunk injects into editor.pendingPrBugs
    const noHunkConflict: GameState = {
      ...withHunkConflict,
      editor: { ...withHunkConflict.editor, hunks: [] },
    };
    const wrongPr = step(noHunkConflict, { type: "ResolveMergeConflict", choice: "theirs" });
    expect(wrongPr.state.editor.pendingPrBugs).toHaveLength(1);
    expect(wrongPr.state.editor.pendingPrBugs[0]?.bugType).toBe("agent_wandered");

    // Timeout counts down on Tick and resolves expiry as wrong pick so play never deadlocks
    const partialTick = step(withHunkConflict, { type: "Tick", dt: seconds(5) });
    expect(partialTick.state.mergeConflict?.remainingSec).toBe(seconds(10));
    const timedOut = step(partialTick.state, { type: "Tick", dt: seconds(10) });
    expect(timedOut.state.mergeConflict).toBeNull();
    expect(timedOut.state.editor.hunks[0]?.bug?.bugType).toBe("agent_wandered");
    expect(timedOut.state.stats.mergeConflictsResolved).toBe(0);
  });

  it("triggers ambient keyboard_cat deterministically on Tick when an active hunk is in editor", () => {
    const base = createInitialState(77);
    const withHunk: GameState = {
      ...base,
      editor: {
        ...base.editor,
        hunks: [
          {
            id: "h-cat",
            laneIndex: 0,
            ticketId: "t-01-button-blue",
            templateId: "ht-1",
            filePath: "src/button.ts",
            lines: [{ lineNumber: 1, kind: "add", text: "color: blue;" }],
            status: "pending",
            streamProgress: ratio(1),
            bug: null,
            reviewedByPlayer: false,
            createdAtSec: seconds(0),
          },
        ],
      },
    };

    let unlockedCat = false;
    for (let seed = 1; seed <= 400; seed += 1) {
      const res = step(
        { ...withHunk, rng: createInitialState(seed).rng },
        { type: "Tick", dt: seconds(10) },
      );
      if (res.state.stats.catWalkedKeyboard > 0) {
        expect(res.state.achievements).toContain("keyboard_cat");
        unlockedCat = true;
        break;
      }
    }
    expect(unlockedCat).toBe(true);
  });

  it("computes real sustainedHunksPerSec scaling with Swarm lanes/upgrades while excluding bursts", () => {
    const base = createInitialState(19);
    const slowRate = computeSustainedHunksPerSec(base);
    const swarm: GameState = {
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior" },
      currencies: { ...base.currencies, tokens: tokens(200), tokenCap: tokens(200) },
      model: {
        ...base.model,
        activeModelId: "quill-swarm",
        availableModelIds: ["tab-complete", "quill-swarm"],
        unlockedModelIds: ["tab-complete", "quill-swarm"],
      },
      upgrades: {
        ...base.upgrades,
        tools: { fast_stream: 5, pro_plan: 5, enterprise_plan: 5 },
        skills: { swarm_lanes: 4 },
      },
      sprint: { ...base.sprint, hunksRequiredForTicket: hunkCount(50) },
    };
    const fastRate = computeSustainedHunksPerSec(swarm);
    expect(fastRate).toBeGreaterThan(slowRate);

    const withFlowAndGolden: GameState = {
      ...swarm,
      flow: { meter: ratio(0), activeRemainingSec: seconds(10), durationSec: seconds(12) },
      events: {
        ...swarm.events,
        activeEvent: {
          kind: "golden_prompt",
          id: "gp-burst",
          phase: "active",
          remainingSec: seconds(8),
          durationSec: seconds(10),
          speedMultiplier: 5,
        },
      },
    };
    expect(computeSustainedHunksPerSec(withFlowAndGolden)).toBeCloseTo(fastRate, 6);
  });

  it("runs Quill Swarm across 2..8 parallel lanes and resolves interactive ours/theirs MergeConflict", () => {
    const base = createInitialState(44);
    const swarm: GameState = {
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior" },
      currencies: { ...base.currencies, tokens: tokens(200), tokenCap: tokens(200) },
      model: {
        ...base.model,
        activeModelId: "quill-swarm",
        availableModelIds: ["tab-complete", "quill-swarm"],
        unlockedModelIds: ["tab-complete", "quill-swarm"],
      },
      upgrades: {
        ...base.upgrades,
        tools: { plus_plan: 6, max_plan: 5 },
        skills: { swarm_lanes: 6 },
      },
      sprint: {
        ...base.sprint,
        activeTicketId: "t3-11-swarm-lanes",
        hunksRequiredForTicket: hunkCount(72),
      },
      agentAutoPromptCooldownSec: seconds(0),
    };

    expect(effectiveSwarmLaneCount(swarm)).toBe(8);
    const ticked = step(swarm, { type: "Tick", dt: seconds(0.2) });
    expect(ticked.state.swarmLaneCount).toBe(8);
    expect(new Set(ticked.state.editor.hunks.map((h) => h.laneIndex)).size).toBe(8);
    expect(ticked.state.achievements).toContain("swarm_commander");

    let conflictState: GameState | null = null;
    for (let seed = 1; seed <= 30; seed += 1) {
      const res = step(
        { ...swarm, rng: createInitialState(seed).rng },
        { type: "Tick", dt: seconds(0.2) },
      );
      if (res.state.mergeConflict !== null) {
        expect(res.events.some((e) => e.type === "MergeConflictTriggered" && !e.resolved)).toBe(
          true,
        );
        conflictState = res.state;
        break;
      }
    }
    expect(conflictState).not.toBeNull();
    if (conflictState?.mergeConflict === null || conflictState === null) return;

    const correct = conflictState.mergeConflict.correctSide;
    const resolved = step(conflictState, { type: "ResolveMergeConflict", choice: correct });
    expect(resolved.state.mergeConflict).toBeNull();
    expect(resolved.state.stats.mergeConflictsResolved).toBe(1);
    expect(resolved.state.currencies.xp).toBeGreaterThan(conflictState.currencies.xp);
    expect(resolved.events.some((e) => e.type === "MergeConflictTriggered" && e.resolved)).toBe(
      true,
    );
  });

  it("auto-accepts finished hunks in YOLO before auto-prompting the next hunk in the same tick", () => {
    const base = createInitialState(88);
    const yoloAgent: GameState = {
      ...base,
      clock: { ...base.clock, act: 2, careerLevel: "mid" },
      currencies: { ...base.currencies, tokens: tokens(60), tokenCap: tokens(60) },
      model: {
        ...base.model,
        activeModelId: "quill-agent",
        availableModelIds: ["tab-complete", "quill-agent"],
        unlockedModelIds: ["tab-complete", "quill-agent"],
      },
      upgrades: {
        ...base.upgrades,
        tools: { fast_stream: 2, yolo_mode_unlock: 1 },
        toggles: { yoloMode: true, fridayDeploys: false },
      },
      sprint: {
        ...base.sprint,
        activeTicketId: "t2-01-ai-summary-button",
        hunksRequiredForTicket: hunkCount(32),
      },
      editor: {
        ...base.editor,
        hunks: [
          {
            id: "h-finishing",
            laneIndex: 0,
            ticketId: "t2-01-ai-summary-button",
            templateId: "ht-1",
            filePath: "src/claims.ts",
            lines: [{ lineNumber: 1, kind: "add", text: "export const ok = true;" }],
            status: "streaming",
            streamProgress: ratio(0.95),
            bug: null,
            reviewedByPlayer: false,
            createdAtSec: seconds(0),
          },
        ],
      },
      agentAutoPromptCooldownSec: seconds(0),
    };

    const ticked = step(yoloAgent, { type: "Tick", dt: seconds(0.2) });
    expect(ticked.state.stats.yoloHunksAccepted).toBe(1);
    expect(ticked.events.some((e) => e.type === "HunkAccepted" && e.hunkId === "h-finishing")).toBe(
      true,
    );
    expect(ticked.events.some((e) => e.type === "HunkStreamed")).toBe(true);
    expect(ticked.state.editor.hunks.some((h) => h.status === "streaming")).toBe(true);
    expect(ticked.state.agentAutoPromptCooldownSec).toBeCloseTo(
      effectiveAutoPromptIntervalSec(yoloAgent),
      5,
    );
  });
});
