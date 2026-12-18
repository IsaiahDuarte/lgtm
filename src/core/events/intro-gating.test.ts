import { describe, expect, it } from "vitest";
import { CORE_TUNING } from "../content/events";
import { createInitialState } from "../state";
import { step } from "../step";
import { arr, seconds, users } from "../units";
import { canSpawnNaturalChallenge } from "./challenges";

describe("Phase 0 first-PR onboarding event gating", () => {
  it("never spawns Golden Prompts, hazard incidents, or natural DM challenges while ticketsShipped < 1", () => {
    const initial = createInitialState(301);
    expect(canSpawnNaturalChallenge(initial)).toBe(false);

    // Advance well past Golden Prompt and DM decision timers with 0 tickets shipped
    const advanced = {
      ...initial,
      clock: {
        ...initial.clock,
        elapsedSec: seconds(
          Math.max(initial.events.nextGoldenPromptAtSec, CORE_TUNING.squawk.dmDecisionCooldownSec) +
            60,
        ),
      },
      product: { ...initial.product, users: users(5000), arr: arr(50000) },
      prod: {
        ...initial.prod,
        latentBugs: [
          {
            id: "lb-pre-ship",
            bugType: "hardcoded_secret" as const,
            severity: "critical" as const,
            ticketId: "t-01-blue-button",
            introducedAtSec: seconds(1),
          },
        ],
      },
      stats: { ...initial.stats, hunksAccepted: 1, ticketsShipped: 0, careerTicketsShipped: 0 },
    };

    const ticked = step(advanced, { type: "Tick", dt: seconds(10) });
    expect(ticked.state.events.pendingWarning).toBeNull();
    expect(ticked.state.events.activeEvent).toBeNull();
    expect(ticked.state.events.activeChallenge).toBeNull();
    expect(ticked.state.squawk.pendingDmDecision).toBeNull();
    expect(ticked.events.some((e) => e.type === "EventWarningIssued")).toBe(false);
    expect(ticked.events.some((e) => e.type === "GoldenPromptSpawned")).toBe(false);
    expect(ticked.events.some((e) => e.type === "ChallengeStarted")).toBe(false);
  });

  it("allows Golden Prompts and natural DM challenges once the first ticket has shipped", () => {
    const initial = createInitialState(302);
    const postShip = {
      ...initial,
      clock: {
        ...initial.clock,
        elapsedSec: seconds(initial.events.nextGoldenPromptAtSec + 10),
      },
      stats: { ...initial.stats, ticketsShipped: 1, careerTicketsShipped: 1 },
    };
    expect(canSpawnNaturalChallenge(postShip)).toBe(true);

    const ticked = step(postShip, { type: "Tick", dt: seconds(1) });
    expect(ticked.state.events.pendingWarning?.kind).toBe("golden_prompt");
  });

  it("keeps Golden Prompts and natural challenges active after a job hop or CompleteTutorialIntro", () => {
    const initial = createInitialState(303);
    const postHop = {
      ...initial,
      clock: {
        ...initial.clock,
        act: 3 as const,
        elapsedSec: seconds(initial.events.nextGoldenPromptAtSec + 10),
      },
      tutorial: { ...initial.tutorial, introCompleted: true },
      stats: { ...initial.stats, ticketsShipped: 0, careerTicketsShipped: 25 },
    };
    expect(canSpawnNaturalChallenge(postHop)).toBe(true);
    const tickedHop = step(postHop, { type: "Tick", dt: seconds(1) });
    expect(tickedHop.state.events.pendingWarning?.kind).toBe("golden_prompt");

    const completedIntro = step(initial, { type: "CompleteTutorialIntro" }).state;
    expect(canSpawnNaturalChallenge(completedIntro)).toBe(true);
  });
});
