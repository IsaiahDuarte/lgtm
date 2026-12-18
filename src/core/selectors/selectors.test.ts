import { describe, expect, it } from "vitest";
import { CORE_TUNING } from "../content/events";
import { ACT1_UPGRADES } from "../content/upgrades";
import { createInitialState } from "../state";
import { dollars, hunkCount, ratio, seconds, tokens } from "../units";
import {
  canPrompt,
  canTriggerFlow,
  getDerivedStats,
  getNextBuyRecommendation,
  getUpgradeListForCategory,
  isDeadTime,
} from "./selectors";

describe("core read-only selectors", () => {
  it("computes derived stats snapshot, canPrompt, canTriggerFlow, and isDeadTime accurately", () => {
    const base = createInitialState(1);
    const derived = getDerivedStats(base);
    expect(derived.tokenCap).toBe(CORE_TUNING.tokens.initialCap);
    expect(derived.tokenRefillPerSec).toBe(CORE_TUNING.tokens.initialRefillPerSec);
    expect(derived.aiReviewTokenCost).toBe(CORE_TUNING.review.aiReviewTokenCost);
    expect(derived.reviewTokenCost).toBe(CORE_TUNING.review.aiReviewTokenCost);
    expect(derived.activeTicketPreview).not.toBeNull();
    expect(derived.activeTicketPreview?.usersGained).toBeGreaterThan(0);
    expect(derived.activeTicketPreview?.dollarsPerMin).toBeGreaterThan(0);
    expect(derived.activeTicketPreview?.isFridayDeploy).toBe(false);
    expect(derived.linesPerHunk).toBe(1);
    expect(derived.linesPerReviewTap).toBe(1);
    expect(derived.skimDurationSec).toBe(CORE_TUNING.review.baseSkimDurationSec);
    expect(derived.reviewBountyDollars).toBe(0);
    expect(derived.lgtmStreak).toBe(0);
    expect(derived.lgtmStreakMultiplier).toBe(1);
    expect(derived.lgtmBountyDollars).toBe(
      Math.round(
        CORE_TUNING.economy.hunkAcceptMinDollars * CORE_TUNING.economy.lgtmBountyMultiplier,
      ),
    );
    expect(derived.hasBugSense).toBe(false);
    expect(derived.isOverloaded).toBe(false);

    const speedUpgrade = ACT1_UPGRADES.find((u) => u.id === "review_speed");
    const perLevel = speedUpgrade?.effectPerLevel ?? 0;
    const baseSec = CORE_TUNING.review.baseSkimDurationSec;
    const minSec = CORE_TUNING.review.minSkimDurationSec;
    const fastReader = {
      ...base,
      upgrades: { ...base.upgrades, skills: { review_speed: 2 } },
    };
    expect(getDerivedStats(fastReader).skimDurationSec).toBeCloseTo(
      Math.max(minSec, baseSec / (1 + 2 * perLevel)),
    );
    const maxLevels = Math.ceil(baseSec / minSec / Math.max(perLevel, 0.01)) + 2;
    const maxReader = {
      ...base,
      upgrades: { ...base.upgrades, skills: { review_speed: maxLevels } },
    };
    expect(getDerivedStats(maxReader).skimDurationSec).toBe(minSec);
    const noTicket = { ...base, sprint: { ...base.sprint, activeTicketId: null } };
    expect(getDerivedStats(noTicket).activeTicketPreview).toBeNull();
    expect(canPrompt(base)).toBe(true);
    expect(canTriggerFlow(base)).toBe(false);
    expect(isDeadTime(base)).toBe(false);

    // Out of tokens with nothing else to do -> dead time
    const dry = {
      ...base,
      currencies: { ...base.currencies, tokens: tokens(0) },
      flow: { ...base.flow, meter: ratio(1) },
    };
    expect(canPrompt(dry)).toBe(false);
    expect(canTriggerFlow(dry)).toBe(true);
    expect(isDeadTime(dry)).toBe(true);

    // Having a reviewQueue item eliminates dead time
    const withQueue = {
      ...dry,
      reviewQueue: [
        {
          id: "q-1",
          hunkId: "h-1",
          commitHash: "",
          prId: null,
          ticketId: "t-01-blue-button",
          lines: [],
          bug: null,
          queuedAtSec: seconds(0),
        },
      ],
    };
    expect(isDeadTime(withQueue)).toBe(false);
  });

  it("sorts upgrade lists affordable-first with formatted {{effect}} copy and picks next-buy recommendation", () => {
    const base = createInitialState(2);
    const poorRec = getNextBuyRecommendation(base);
    expect(poorRec?.def.id).toBe("context_boost");
    expect(poorRec?.formattedEffectText).not.toContain("{{effect}}");

    const funded = {
      ...base,
      currencies: { ...base.currencies, dollars: dollars(100) },
    };
    const toolsList = getUpgradeListForCategory(funded, "tools");
    const firstNonAffordable = toolsList.findIndex((entry) => !entry.affordable);
    expect(firstNonAffordable).toBeGreaterThan(0);
    for (let i = 0; i < firstNonAffordable; i += 1) {
      expect(toolsList[i]?.affordable).toBe(true);
    }

    // auto_commit costs $75 and has changesPlay: true -> recommended first when affordable
    const rec = getNextBuyRecommendation(funded);
    expect(rec?.def.id).toBe("auto_commit");

    // Maxed upgrades sort last, locked upgrades sort after unlocked
    const maxedState = {
      ...funded,
      upgrades: { ...funded.upgrades, tools: { auto_commit: 1, context_boost: 5 } },
    };
    const listAfterMax = getUpgradeListForCategory(maxedState, "tools");
    const lastEntry = listAfterMax[listAfterMax.length - 1];
    expect(lastEntry?.maxed).toBe(true);
    expect(lastEntry?.nextCost).toBeNull();
  });

  it("reports non-dead-time when active event, interactive hunk, or manual PR is present", () => {
    const base = createInitialState(3);
    const dry = { ...base, currencies: { ...base.currencies, tokens: tokens(0) } };
    expect(isDeadTime(dry)).toBe(true);

    const withEvent = {
      ...dry,
      events: {
        ...dry.events,
        activeEvent: {
          kind: "golden_prompt" as const,
          id: "gp-1",
          phase: "drifting" as const,
          remainingSec: seconds(5),
          durationSec: seconds(12),
          speedMultiplier: 5,
        },
      },
    };
    expect(isDeadTime(withEvent)).toBe(false);

    const withManualPr = {
      ...dry,
      pipeline: {
        ...dry.pipeline,
        pullRequests: [
          {
            id: "pr-1",
            ticketId: "t-01-blue-button",
            commitHashes: [],
            stage: "merge" as const,
            stageDurationSec: seconds(1.5),
            stageRemainingSec: seconds(1.5),
            status: "waiting_manual" as const,
            ciChecksPassed: 4,
            ciChecksTotal: 4,
            bugs: [],
            reviewer: "priya" as const,
            bounce: null,
          },
        ],
      },
    };
    expect(isDeadTime(withManualPr)).toBe(false);

    const withReadyCommit = {
      ...dry,
      editor: { ...dry.editor, hunksAcceptedSinceLastCommit: hunkCount(1) },
    };
    expect(isDeadTime(withReadyCommit)).toBe(false);

    const withStreamingHunk = {
      ...dry,
      editor: {
        ...dry.editor,
        hunks: [
          {
            id: "h-stream",
            laneIndex: 0,
            ticketId: "t-01-blue-button",
            templateId: "ht-1",
            filePath: "src/a.ts",
            lines: [],
            status: "streaming" as const,
            streamProgress: ratio(0.5),
            bug: null,
            reviewedByPlayer: false,
            createdAtSec: seconds(0),
          },
        ],
      },
    };
    expect(isDeadTime(withStreamingHunk)).toBe(false);

    const bouncedPr = {
      id: "pr-bounced",
      ticketId: "t-01-blue-button",
      commitHashes: ["abc1234"],
      stage: "ci" as const,
      stageRemainingSec: seconds(0),
      stageDurationSec: seconds(4),
      status: "bounced" as const,
      ciChecksPassed: 1,
      ciChecksTotal: 4,
      bugs: [],
      reviewer: "priya" as const,
      bounce: { bugType: null, caughtBy: "ci" as const, isFlaky: true },
    };
    const withFixableBouncedPr = {
      ...base,
      currencies: { ...base.currencies, tokens: tokens(2) },
      sprint: { ...base.sprint, hunksCommittedInTicket: base.sprint.hunksRequiredForTicket },
      pipeline: { ...base.pipeline, pullRequests: [bouncedPr] },
    };
    expect(isDeadTime(withFixableBouncedPr)).toBe(false);
    const withUnaffordableBouncedPr = {
      ...withFixableBouncedPr,
      currencies: { ...base.currencies, tokens: tokens(0) },
    };
    expect(isDeadTime(withUnaffordableBouncedPr)).toBe(true);

    // When all tools are maxed and none affordable, getNextBuyRecommendation falls back to skills/practices
    const allToolsMax: Record<string, number> = {};
    const allSkillsMax: Record<string, number> = {};
    const allPracticesMax: Record<string, number> = {};
    for (const def of ACT1_UPGRADES) {
      if (def.category === "tools") allToolsMax[def.id] = def.maxLevel;
      else if (def.category === "skills") allSkillsMax[def.id] = def.maxLevel;
      else allPracticesMax[def.id] = def.maxLevel;
    }
    const toolsOnlyMaxed = {
      ...base,
      model: { ...base.model, availableModelIds: ["tab-complete", "quill-chat"] },
      upgrades: { ...base.upgrades, tools: allToolsMax },
    };
    expect(getNextBuyRecommendation(toolsOnlyMaxed)?.def.category).toBe("skills");

    const allMaxed = {
      ...toolsOnlyMaxed,
      upgrades: {
        ...base.upgrades,
        tools: allToolsMax,
        skills: allSkillsMax,
        practices: allPracticesMax,
      },
    };
    expect(getNextBuyRecommendation(allMaxed)).toBeNull();
  });
});
