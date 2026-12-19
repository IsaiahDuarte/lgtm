import { describe, expect, it } from "vitest";
import { CORE_TUNING } from "../content/events";
import type { PullRequest } from "../domain-types";
import { shipPullRequest } from "../pipeline/ship";
import type { SquawkDmDecisionKind } from "../squawk-types";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { hunkCount, seconds, tokens } from "../units";

function withPendingDm(state: GameState, kind: SquawkDmDecisionKind): GameState {
  return {
    ...state,
    squawk: {
      ...state.squawk,
      pendingDmDecision: {
        id: `dm-${kind}`,
        kind,
        sender: kind === "clean_ship" ? "priya" : "marcus",
        lineId: `sq-dm-${kind}`,
        acceptLabel: "Accept",
        declineLabel: "Decline",
        createdAtSec: seconds(20),
      },
    },
  };
}

function makeDeployPr(id: string, ticketId: string, withBug: boolean): PullRequest {
  return {
    id,
    ticketId,
    commitHashes: ["abc1234"],
    stage: "deploy",
    stageRemainingSec: seconds(1),
    stageDurationSec: seconds(2),
    status: "active",
    ciChecksPassed: 4,
    ciChecksTotal: 4,
    bugs: withBug
      ? [
          {
            id: "bug-1",
            bugType: "off_by_one",
            severity: "minor",
            lineIndex: 0,
            tell: "Off by one",
          },
        ]
      : [],
    reviewer: "priya",
    bounce: null,
  };
}

describe("V4.1 DM mini-challenges (clean_ship & prompt_sprint)", () => {
  it("runs clean_ship: ignores buggy PR ships, completes on 0-bug PR ship, and expires cleanly", () => {
    const started = step(withPendingDm(createInitialState(31), "clean_ship"), {
      type: "SquawkAnswerDm",
      decisionId: "dm-clean_ship",
      accept: true,
    });
    expect(started.state.events.activeChallenge?.kind).toBe("clean_ship");
    expect(started.state.events.activeChallenge?.durationSec).toBe(
      CORE_TUNING.challenges.cleanShipDurationSec,
    );

    const ticketId = started.state.sprint.activeTicketId ?? "t-01-fix-the-button";
    // Shipping a buggy PR must NOT complete clean_ship
    const buggyShip = shipPullRequest(started.state, makeDeployPr("pr-buggy", ticketId, true));
    expect(buggyShip.state.events.activeChallenge?.kind).toBe("clean_ship");
    expect(buggyShip.events.some((e) => e.type === "ChallengeCompleted")).toBe(false);

    // Shipping a clean PR (0 bugs) completes clean_ship and pays cash + XP + lifetimeXp
    const dollarsBefore = buggyShip.state.currencies.dollars;
    const lifetimeBefore = buggyShip.state.stats.lifetimeXp;
    const cleanShip = shipPullRequest(buggyShip.state, makeDeployPr("pr-clean", ticketId, false));
    expect(cleanShip.state.events.activeChallenge).toBeNull();
    const completed = cleanShip.events.find((e) => e.type === "ChallengeCompleted");
    expect(completed?.type).toBe("ChallengeCompleted");
    if (completed?.type === "ChallengeCompleted") {
      expect(completed.kind).toBe("clean_ship");
      expect(cleanShip.state.currencies.dollars).toBe(dollarsBefore + completed.rewardDollars);
      expect(cleanShip.state.stats.lifetimeXp).toBeGreaterThanOrEqual(
        lifetimeBefore + completed.rewardXp,
      );
    }

    // Expiry path emits ChallengeFailed
    const expired = step(started.state, {
      type: "Tick",
      dt: seconds(CORE_TUNING.challenges.cleanShipDurationSec + 1),
    });
    expect(expired.state.events.activeChallenge).toBeNull();
    expect(
      expired.events.some((e) => e.type === "ChallengeFailed" && e.kind === "clean_ship"),
    ).toBe(true);
  });

  it("runs prompt_sprint: advances on each Prompt up to target 4, pays cash + XP, and expires cleanly", () => {
    const init = createInitialState(32);
    const base: GameState = {
      ...withPendingDm(init, "prompt_sprint"),
      currencies: { ...init.currencies, tokens: tokens(20) },
      sprint: { ...init.sprint, hunksRequiredForTicket: hunkCount(5) },
    };
    const started = step(base, {
      type: "SquawkAnswerDm",
      decisionId: "dm-prompt_sprint",
      accept: true,
    });
    expect(started.state.events.activeChallenge?.kind).toBe("prompt_sprint");
    expect(started.state.events.activeChallenge?.target).toBe(
      CORE_TUNING.challenges.promptSprintTargetPrompts,
    );

    let current = started.state;
    const target = CORE_TUNING.challenges.promptSprintTargetPrompts;
    for (let i = 1; i < target; i += 1) {
      const prompted = step(current, { type: "Prompt" });
      expect(prompted.state.events.activeChallenge?.progress).toBe(i);
      current = prompted.state;
    }

    const dollarsBefore = current.currencies.dollars;
    const lifetimeBefore = current.stats.lifetimeXp;
    const finalPrompt = step(current, { type: "Prompt" });
    expect(finalPrompt.state.events.activeChallenge).toBeNull();
    const completed = finalPrompt.events.find((e) => e.type === "ChallengeCompleted");
    expect(completed?.type).toBe("ChallengeCompleted");
    if (completed?.type === "ChallengeCompleted") {
      expect(completed.kind).toBe("prompt_sprint");
      expect(finalPrompt.state.currencies.dollars).toBe(dollarsBefore + completed.rewardDollars);
      expect(finalPrompt.state.stats.lifetimeXp).toBe(lifetimeBefore + completed.rewardXp);
    }

    // Expiry path emits ChallengeFailed
    const expired = step(started.state, {
      type: "Tick",
      dt: seconds(CORE_TUNING.challenges.promptSprintDurationSec + 1),
    });
    expect(expired.state.events.activeChallenge).toBeNull();
    expect(
      expired.events.some((e) => e.type === "ChallengeFailed" && e.kind === "prompt_sprint"),
    ).toBe(true);
  });

  it("does not advance prompt_sprint from Act 2/3 auto-prompting models without player Prompt commands", () => {
    const init = createInitialState(33);
    const act2Base: GameState = {
      ...withPendingDm(init, "prompt_sprint"),
      clock: { ...init.clock, act: 2, careerLevel: "mid" },
      model: {
        ...init.model,
        activeModelId: "quill-agent",
        availableModelIds: ["tab-complete", "quill-agent"],
        unlockedModelIds: ["tab-complete", "quill-agent"],
      },
      currencies: { ...init.currencies, tokens: tokens(200), tokenCap: tokens(200) },
      upgrades: { ...init.upgrades, tools: { plus_plan: 5 } },
      sprint: { ...init.sprint, hunksRequiredForTicket: hunkCount(10) },
    };
    const started = step(act2Base, {
      type: "SquawkAnswerDm",
      decisionId: "dm-prompt_sprint",
      accept: true,
    });
    expect(started.state.events.activeChallenge?.kind).toBe("prompt_sprint");

    let current = started.state;
    let streamedByAuto = 0;
    for (let i = 0; i < 10; i += 1) {
      const ticked = step(current, { type: "Tick", dt: seconds(1) });
      streamedByAuto += ticked.events.filter((e) => e.type === "HunkStreamed").length;
      current = ticked.state;
    }
    expect(streamedByAuto).toBeGreaterThan(0);
    expect(current.events.activeChallenge?.kind).toBe("prompt_sprint");
    expect(current.events.activeChallenge?.progress).toBe(0);
  });
});
