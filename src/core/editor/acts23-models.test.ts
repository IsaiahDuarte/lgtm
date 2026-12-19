import { describe, expect, it } from "vitest";
import { getHunkTemplatesForAct } from "../content/catalog";
import type { PullRequest } from "../domain-types";
import { effectiveBugChance, effectiveStreamDurationSec, incidentHazardPerMin } from "../formulas";
import { isGameFriday } from "../formulas-v1";
import { getTicketDef } from "../progression/tickets";
import { createInitialState, DAY_DURATION_SEC } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { arr, hunkCount, ratio, seconds, tokens, users } from "../units";
import { renderEditorHunk } from "./hunk-render";

function makeAct2State(seed: number): GameState {
  const base = createInitialState(seed);
  return {
    ...base,
    clock: { ...base.clock, act: 2, careerLevel: "mid" },
    currencies: { ...base.currencies, tokens: tokens(50), tokenCap: tokens(50) },
    upgrades: { ...base.upgrades, tools: { plus_plan: 4 } },
    sprint: {
      ...base.sprint,
      activeTicketId: "t2-01-ai-summary-button",
      hunksRequiredForTicket: hunkCount(32),
    },
  };
}

describe("Act 2-3 models, quirks, Swarm lanes, YOLO, and Friday deploys", () => {
  it("auto-prompts with Quill Agent on Tick and biases wanders/deletes_tests quirks", () => {
    const act2 = makeAct2State(10);
    const withAgent: GameState = {
      ...act2,
      model: {
        ...act2.model,
        activeModelId: "quill-agent",
        availableModelIds: ["tab-complete", "quill-chat", "quill-agent"],
        unlockedModelIds: ["tab-complete", "quill-chat", "quill-agent"],
      },
      agentAutoPromptCooldownSec: seconds(0.2),
    };

    const tick1 = step(withAgent, { type: "Tick", dt: seconds(0.1) });
    expect(tick1.state.editor.hunks).toHaveLength(0);

    const tick2 = step(tick1.state, { type: "Tick", dt: seconds(0.2) });
    expect(tick2.events.some((e) => e.type === "HunkStreamed")).toBe(true);
    expect(tick2.state.editor.hunks).toHaveLength(1);

    const mixedTemplate = getHunkTemplatesForAct(2).find(
      (t) => t.bugVariants.some((v) => v.bugType === "agent_wandered") && t.bugVariants.length > 1,
    );
    const deletedTestsTemplate = getHunkTemplatesForAct(2).find(
      (t) => t.bugVariants.some((v) => v.bugType === "deleted_tests") && t.bugVariants.length > 1,
    );
    expect(mixedTemplate).toBeDefined();
    expect(deletedTestsTemplate).toBeDefined();
    const ticket = getTicketDef("t2-01-ai-summary-button");
    if (mixedTemplate !== undefined) {
      let sawWandered = false;
      for (let seed = 1; seed <= 40; seed += 1) {
        const rendered = renderEditorHunk(
          { ...withAgent, rng: createInitialState(seed).rng },
          ticket,
          0,
          [mixedTemplate],
        );
        if (rendered.hunk.bug?.bugType === "agent_wandered") sawWandered = true;
      }
      expect(sawWandered).toBe(true);
    }
    if (deletedTestsTemplate !== undefined) {
      const yoloStanceState: GameState = {
        ...withAgent,
        v6: { ...withAgent.v6, stance: "yolo" },
      };
      let sawDeletedTests = false;
      for (let seed = 1; seed <= 40; seed += 1) {
        const rendered = renderEditorHunk(
          { ...yoloStanceState, rng: createInitialState(seed).rng },
          ticket,
          0,
          [deletedTestsTemplate],
        );
        if (rendered.hunk.bug?.bugType === "deleted_tests") sawDeletedTests = true;
      }
      expect(sawDeletedTests).toBe(true);
    }
  });

  it("probabilistically triggers Quill 3 Reasoning 0.5s stall + Thinking bubble and rewards TapThinkingBubble", () => {
    const base = createInitialState(31);
    expect(step(base, { type: "TapThinkingBubble" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "TapThinkingBubble",
      reason: "invalid_state",
    });

    const act3: GameState = {
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior" },
      currencies: { ...base.currencies, tokens: tokens(400), tokenCap: tokens(400) },
      model: {
        ...base.model,
        activeModelId: "quill-3-reasoning",
        availableModelIds: ["tab-complete", "quill-3-reasoning"],
        unlockedModelIds: ["tab-complete", "quill-3-reasoning"],
      },
      sprint: {
        ...base.sprint,
        activeTicketId: "t3-01-landing-page",
        hunksRequiredForTicket: hunkCount(36),
      },
    };

    expect(effectiveStreamDurationSec(act3)).toBeCloseTo(1.8, 2);

    let stalledState: GameState | null = null;
    let sawStall = false;
    let sawNoStall = false;
    for (let seed = 1; seed <= 40; seed += 1) {
      const prompted = step({ ...act3, rng: createInitialState(seed).rng }, { type: "Prompt" });
      const hunk = prompted.state.editor.hunks[0];
      if (hunk?.stallRemainingSec !== undefined) {
        sawStall = true;
        expect(prompted.state.thinkingBubbleText).not.toBeNull();
        stalledState ??= prompted.state;
      } else {
        sawNoStall = true;
        expect(prompted.state.thinkingBubbleText).toBeNull();
      }
    }
    expect(sawStall).toBe(true);
    expect(sawNoStall).toBe(true);
    if (stalledState === null) return;

    // During 0.5s overthink stall, streamProgress holds at 0 until stall completes
    const midStall = step(stalledState, { type: "Tick", dt: seconds(0.25) });
    expect(midStall.state.editor.hunks[0]?.streamProgress).toBe(0);
    expect(midStall.state.editor.hunks[0]?.stallRemainingSec).toBeCloseTo(0.25, 2);
    const pastStall = step(midStall.state, { type: "Tick", dt: seconds(0.45) });
    expect(pastStall.state.editor.hunks[0]?.stallRemainingSec).toBeUndefined();
    expect(pastStall.state.editor.hunks[0]?.streamProgress).toBeGreaterThan(0);

    const firstBubble = stalledState.thinkingBubbleText;
    const tapped = step(stalledState, { type: "TapThinkingBubble" });
    expect(tapped.state.currencies.xp).toBeGreaterThan(act3.currencies.xp);
    expect(tapped.state.thinkingBubbleText).not.toBe(firstBubble);
  });

  it("enables YOLO mode auto-accept, 3x speed, 2x bugs, and Friday deploys 2x/3x", () => {
    const act2 = makeAct2State(51);
    const unlocked: GameState = {
      ...act2,
      upgrades: {
        ...act2.upgrades,
        tools: { yolo_mode_unlock: 1, friday_deploys_unlock: 1 },
      },
    };
    const yoloOn = step(unlocked, { type: "ToggleFeature", feature: "yoloMode", enabled: true });
    expect(yoloOn.state.upgrades.toggles.yoloMode).toBe(true);
    expect(effectiveStreamDurationSec(yoloOn.state)).toBeLessThan(
      effectiveStreamDurationSec(unlocked),
    );
    expect(effectiveBugChance(yoloOn.state)).toBeGreaterThan(effectiveBugChance(unlocked));

    const prompted = step(yoloOn.state, { type: "Prompt" });
    const streamed = step(prompted.state, { type: "Tick", dt: seconds(1.5) });
    expect(streamed.state.stats.yoloHunksAccepted).toBeGreaterThanOrEqual(1);

    // Rare rm -rf recovery triggers across YOLO auto-accept batches
    let sawRmRf = false;
    const pendingBatch = Array.from({ length: 5 }, (_, idx) => ({
      id: `h-yolo-${String(idx)}`,
      laneIndex: 0,
      ticketId: "t2-01-ai-summary-button",
      templateId: "ht-1",
      filePath: "src/a.ts",
      lines: [{ lineNumber: 1, kind: "add" as const, text: "const x = 1;" }],
      status: "pending" as const,
      streamProgress: ratio(1),
      bug: null,
      reviewedByPlayer: false,
      createdAtSec: seconds(0),
    }));
    for (let seed = 1; seed <= 1000; seed += 1) {
      const yoloBatch: GameState = {
        ...yoloOn.state,
        rng: createInitialState(seed).rng,
        editor: { ...yoloOn.state.editor, hunks: pendingBatch },
      };
      const tickRes = step(yoloBatch, { type: "Tick", dt: seconds(0.1) });
      if (tickRes.state.stats.rmRfSurvived > 0) {
        sawRmRf = true;
        expect(tickRes.state.achievements).toContain("rm_rf_survivor");
        break;
      }
    }
    expect(sawRmRf).toBe(true);

    const fridayState: GameState = {
      ...unlocked,
      clock: { ...unlocked.clock, elapsedSec: seconds(DAY_DURATION_SEC * 4 + 10) },
      product: { ...unlocked.product, users: users(1000), arr: arr(50000) },
      prod: {
        ...unlocked.prod,
        latentBugs: [
          {
            id: "b-fri",
            bugType: "off_by_one",
            severity: "minor",
            ticketId: "t2-01-ai-summary-button",
            introducedAtSec: seconds(10),
          },
        ],
      },
      upgrades: {
        ...unlocked.upgrades,
        toggles: { yoloMode: false, fridayDeploys: true },
      },
    };
    expect(isGameFriday(fridayState)).toBe(true);
    expect(isGameFriday(unlocked)).toBe(false);
    expect(incidentHazardPerMin(fridayState)).toBeCloseTo(
      incidentHazardPerMin({ ...fridayState, upgrades: unlocked.upgrades }) * 3,
      5,
    );

    const deployPr: PullRequest = {
      id: "pr-fri",
      ticketId: "t2-01-ai-summary-button",
      commitHashes: ["abc1234"],
      stage: "deploy",
      stageDurationSec: seconds(2),
      stageRemainingSec: seconds(0.5),
      status: "active",
      ciChecksPassed: 4,
      ciChecksTotal: 4,
      bugs: [],
      reviewer: "priya",
      bounce: null,
    };
    const shipped = step(
      { ...fridayState, pipeline: { ...fridayState.pipeline, pullRequests: [deployPr] } },
      { type: "Tick", dt: seconds(1) },
    );
    const ticket = getTicketDef("t2-01-ai-summary-button");
    expect(
      shipped.events.some(
        (e) =>
          e.type === "TicketShipped" &&
          e.usersGained === ticket.baseUsersReward * 2 &&
          e.arrGained === ticket.baseArrReward * 2,
      ),
    ).toBe(true);
    expect(shipped.state.stats.fridayDeploysShipped).toBe(1);
    expect(shipped.state.achievements).toContain("friday_deployer");
  });
});
