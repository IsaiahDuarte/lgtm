import { describe, expect, it } from "vitest";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { ratio, seconds } from "../units";
import { parseSave, serializeSave } from "./save-codec";
import { validateGameState } from "./validate-state";

describe("Full V1 save codec extensions (achievements, boss, ending, Swarm, Thinking bubble)", () => {
  it("round-trips Full V1 state extensions losslessly and clamps out-of-range values", () => {
    const base = createInitialState(901);
    const v1Rich: GameState = {
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior" },
      achievements: ["button_is_blue", "swarm_commander", "true_ending"],
      boss: {
        bossId: "act3_the_pr",
        act: 3,
        minigameKind: "the_pr_finale",
        startedAtSec: seconds(4200),
        remainingSec: seconds(50),
        durationSec: seconds(60),
        stage: 2,
        totalStages: 5,
        progress: 4,
        target: 10,
        awaitFinaleChoice: false,
      },
      defeatedBossIds: ["act1_big_migration", "act2_the_audit"],
      bossRetryCooldownSec: seconds(12),
      mergeConflict: {
        id: "mc-7",
        laneA: 0,
        laneB: 2,
        filePath: "src/api/auth.ts",
        oursSnippet: "clean()",
        theirsSnippet: "buggy()",
        correctSide: "ours",
        createdAtSec: seconds(4190),
        remainingSec: seconds(12),
        durationSec: seconds(15),
      },
      editor: {
        ...base.editor,
        hunks: [
          {
            id: "h-stall",
            laneIndex: 0,
            ticketId: "t3-01-landing-page",
            templateId: "ht-1",
            filePath: "src/app.ts",
            lines: [{ lineNumber: 1, kind: "add", text: "export const a = 1;" }],
            status: "streaming",
            streamProgress: ratio(0),
            bug: null,
            reviewedByPlayer: false,
            createdAtSec: seconds(4195),
            stallRemainingSec: seconds(0.4),
          },
        ],
      },
      ending: {
        chosenEndingId: "ending_review_true",
        unlockedEndingIds: ["ending_lgtm_chaos", "ending_review_true"],
        endlessUnlocked: true,
        endlessActive: true,
        reachedAtSec: seconds(4300),
      },
      agentAutoPromptCooldownSec: seconds(0.8),
      swarmLaneCount: 6,
      thinkingBubbleText: "Thinking... Is `false` truthy?",
      stats: {
        ...base.stats,
        careerTicketsShipped: 55,
        achievedIncidentTiers: ["S", "A"],
        sustainedHunksPerSec: 2.4,
        thePrOpened: true,
      },
    };

    const raw = serializeSave(v1Rich, 1_734_400_000_000);
    const parsed = parseSave(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.state).toEqual(v1Rich);

    // Clamps swarmLaneCount into [1, 8] and boss stage <= totalStages
    const clamped = validateGameState({
      rng: { seed: 77 },
      swarmLaneCount: 99,
      boss: {
        bossId: "act2_the_audit",
        act: 2,
        minigameKind: "audit_secret_hunt",
        stage: 99,
        totalStages: 5,
        target: 5,
        progress: 2,
      },
      ending: {
        chosenEndingId: "ending_lgtm_chaos",
      },
      mergeConflict: {
        id: "mc-legacy",
        laneA: 0,
        laneB: 1,
        filePath: "src/a.ts",
        oursSnippet: "a",
        theirsSnippet: "b",
        correctSide: "ours",
      },
    });
    expect(clamped.ok).toBe(true);
    if (!clamped.ok) return;
    expect(clamped.value.swarmLaneCount).toBe(8);
    expect(clamped.value.boss?.stage).toBe(5);
    expect(clamped.value.ending?.unlockedEndingIds).toEqual(["ending_lgtm_chaos"]);
    expect(clamped.value.mergeConflict?.durationSec).toBe(15);
    expect(clamped.value.mergeConflict?.remainingSec).toBe(15);
  });

  it("rejects malformed boss, ending, achievements, swarmLaneCount, and stats extras", () => {
    const base = createInitialState(902);
    const badPayloads: readonly unknown[] = [
      { ...base, achievements: "bad" },
      { ...base, defeatedBossIds: [42] },
      { ...base, agentAutoPromptCooldownSec: "bad" },
      { ...base, swarmLaneCount: "bad" },
      { ...base, thinkingBubbleText: 123 },
      { ...base, boss: "bad" },
      { ...base, boss: { bossId: 123, act: 2, minigameKind: "audit_secret_hunt" } },
      { ...base, boss: { bossId: "b", act: 9, minigameKind: "audit_secret_hunt" } },
      { ...base, boss: { bossId: "b", act: 2, minigameKind: "unknown_boss_kind" } },
      {
        ...base,
        boss: { bossId: "b", act: 2, minigameKind: "audit_secret_hunt", awaitFinaleChoice: "yes" },
      },
      { ...base, ending: "bad" },
      { ...base, ending: { chosenEndingId: "bad_ending" } },
      {
        ...base,
        ending: { chosenEndingId: "ending_lgtm_chaos", unlockedEndingIds: ["bad_ending"] },
      },
      {
        ...base,
        ending: { chosenEndingId: "ending_lgtm_chaos", endlessUnlocked: "yes" },
      },
      { ...base, stats: { achievedIncidentTiers: ["Z"] } },
      { ...base, stats: { sustainedHunksPerSec: "bad" } },
      { ...base, bossRetryCooldownSec: "bad" },
      { ...base, mergeConflict: "bad" },
      { ...base, mergeConflict: { id: "mc-1", correctSide: "invalid" } },
      {
        ...base,
        mergeConflict: {
          id: "mc-1",
          laneA: 0,
          laneB: 1,
          filePath: "src/a.ts",
          oursSnippet: "a",
          theirsSnippet: "b",
          correctSide: "ours",
          durationSec: "bad",
        },
      },
      {
        ...base,
        mergeConflict: {
          id: "mc-1",
          laneA: 0,
          laneB: 1,
          filePath: "src/a.ts",
          oursSnippet: "a",
          theirsSnippet: "b",
          correctSide: "ours",
          remainingSec: "bad",
        },
      },
      {
        ...base,
        editor: {
          ...base.editor,
          hunks: [
            {
              id: "h-1",
              laneIndex: 0,
              ticketId: "t-01",
              templateId: "ht-1",
              filePath: "a.ts",
              lines: [],
              status: "streaming",
              streamProgress: 0,
              bug: null,
              reviewedByPlayer: false,
              createdAtSec: 0,
              stallRemainingSec: "bad",
            },
          ],
        },
      },
      { ...base, stats: { thePrOpened: "yes" } },
    ];
    for (const payload of badPayloads) {
      expect(validateGameState(payload).ok).toBe(false);
    }
  });
});
