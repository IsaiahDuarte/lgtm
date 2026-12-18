import { describe, expect, it } from "vitest";
import { CORE_TUNING } from "../content/events";
import type { PullRequest } from "../domain-types";
import { isTutorialIntroCompleted } from "../selectors/selectors";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { seconds, xp } from "../units";

function makeReadyDeployPr(): PullRequest {
  return {
    id: "pr-intro-1",
    ticketId: "t-01-blue-button",
    commitHashes: ["abc1234"],
    stage: "deploy",
    stageDurationSec: seconds(2),
    stageRemainingSec: seconds(0.1),
    status: "active",
    ciChecksPassed: 4,
    ciChecksTotal: 4,
    bugs: [],
    reviewer: "priya",
    bounce: null,
  };
}

describe("tutorial onboarding persistence and veteran guard", () => {
  it("persists CompleteTutorialIntro and DismissTutorialStep idempotently", () => {
    const base = createInitialState(101);
    expect(base.tutorial.introCompleted).toBe(false);
    expect(base.tutorial.dismissedStepIds).toEqual([]);
    expect(isTutorialIntroCompleted(base)).toBe(false);

    const dismissed = step(base, { type: "DismissTutorialStep", stepId: "intro_prompt" });
    expect(dismissed.state.tutorial.dismissedStepIds).toEqual(["intro_prompt"]);
    expect(dismissed.events).toContainEqual({
      type: "TutorialStepDismissed",
      stepId: "intro_prompt",
    });

    const dupDismiss = step(dismissed.state, {
      type: "DismissTutorialStep",
      stepId: "intro_prompt",
    });
    expect(dupDismiss.state).toBe(dismissed.state);
    expect(dupDismiss.events).toEqual([]);

    const blankReject = step(base, { type: "DismissTutorialStep", stepId: "   " });
    expect(blankReject.events[0]).toEqual({
      type: "CommandRejected",
      commandType: "DismissTutorialStep",
      reason: "invalid_state",
    });

    const completed = step(dismissed.state, { type: "CompleteTutorialIntro" });
    expect(completed.state.tutorial.introCompleted).toBe(true);
    expect(isTutorialIntroCompleted(completed.state)).toBe(true);
    expect(completed.events).toContainEqual({ type: "TutorialIntroCompleted" });

    const repeatComplete = step(completed.state, { type: "CompleteTutorialIntro" });
    expect(repeatComplete.state).toBe(completed.state);
    expect(repeatComplete.events).toEqual([]);
  });

  it("auto-completes intro on first ticket ship and enforces act/career veteran guard", () => {
    const base = createInitialState(102);
    const withPr: GameState = {
      ...base,
      pipeline: { ...base.pipeline, pullRequests: [makeReadyDeployPr()] },
    };
    const shipped = step(withPr, { type: "Tick", dt: seconds(0.5) });
    expect(shipped.state.stats.ticketsShipped).toBe(1);
    expect(shipped.state.tutorial.introCompleted).toBe(true);
    expect(isTutorialIntroCompleted(shipped.state)).toBe(true);

    const act2Veteran: GameState = {
      ...base,
      clock: { ...base.clock, act: 2, careerLevel: "mid" },
    };
    expect(isTutorialIntroCompleted(act2Veteran)).toBe(true);

    const careerVeteran: GameState = {
      ...base,
      stats: { ...base.stats, careerTicketsShipped: 1 },
    };
    expect(isTutorialIntroCompleted(careerVeteran)).toBe(true);

    // Explicit Act 1 -> Act 2 promotion also persists introCompleted: true
    const readyAct2: GameState = {
      ...base,
      currencies: {
        ...base.currencies,
        xp: xp(CORE_TUNING.economy.act1PromotionXpRequired),
      },
      sprint: {
        ...base.sprint,
        shippedTicketIds: base.sprint.backlogOrder.slice(
          0,
          CORE_TUNING.economy.act1CompletionTickets,
        ),
      },
    };
    const promoted = step(readyAct2, { type: "AdvanceToAct2" });
    expect(promoted.state.clock.act).toBe(2);
    expect(promoted.state.tutorial.introCompleted).toBe(true);
  });

  it("re-arms Act 1 hints via ResetTutorial and rejects in Act 2+", () => {
    const base = createInitialState(103);
    const dismissed = step(base, { type: "DismissTutorialStep", stepId: "first-prompt" }).state;
    const completed = step(dismissed, { type: "CompleteTutorialIntro" }).state;

    const reset = step(completed, { type: "ResetTutorial" });
    expect(reset.state.tutorial.introCompleted).toBe(false);
    expect(reset.state.tutorial.dismissedStepIds).toEqual([]);
    expect(reset.events).toEqual([]);

    const idempotent = step(reset.state, { type: "ResetTutorial" });
    expect(idempotent.state).toBe(reset.state);
    expect(idempotent.events).toEqual([]);

    const act2: GameState = { ...completed, clock: { ...completed.clock, act: 2 } };
    const rejected = step(act2, { type: "ResetTutorial" });
    expect(rejected.events[0]).toEqual({
      type: "CommandRejected",
      commandType: "ResetTutorial",
      reason: "invalid_state",
    });
  });
});
