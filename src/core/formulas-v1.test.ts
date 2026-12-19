import { describe, expect, it } from "vitest";
import { ACT23_TUNING } from "./content/act23/tuning-act23";
import { EVENTS_TUNING } from "./content/events";
import { effectiveAutoPromptIntervalSec } from "./formulas-v1";
import { createInitialState } from "./state";
import type { GameState } from "./state";
import { seconds } from "./units";

function stateWithModel(modelId: string): GameState {
  const base = createInitialState(11);
  return {
    ...base,
    clock: { ...base.clock, act: 2, careerLevel: "mid" },
    model: {
      activeModelId: modelId,
      availableModelIds: ["tab-complete", modelId],
      unlockedModelIds: ["tab-complete", modelId],
    },
  };
}

describe("effectiveAutoPromptIntervalSec", () => {
  it("scales with model stream speed across Agent, Turbo, Reasoning, and Swarm", () => {
    const agent = stateWithModel("quill-agent");
    const turbo = stateWithModel("quill-2-turbo");
    const reasoning = stateWithModel("quill-3-reasoning");
    const swarm = stateWithModel("quill-swarm");

    expect(effectiveAutoPromptIntervalSec(agent)).toBeCloseTo(
      ACT23_TUNING.autoPrompt.intervalSec,
      5,
    );
    expect(effectiveAutoPromptIntervalSec(turbo)).toBeCloseTo(0.225, 5);
    expect(effectiveAutoPromptIntervalSec(reasoning)).toBeCloseTo(0.8, 5);
    expect(effectiveAutoPromptIntervalSec(swarm)).toBeCloseTo(0.45, 5);
    expect(effectiveAutoPromptIntervalSec(turbo)).toBeLessThan(
      effectiveAutoPromptIntervalSec(agent),
    );
  });

  it("scales with Fast Stream, YOLO Mode, Flow State, and Golden Prompt down to minIntervalSec", () => {
    const reasoning = stateWithModel("quill-3-reasoning");
    const agent = stateWithModel("quill-agent");

    const fastStream: GameState = {
      ...agent,
      upgrades: { ...agent.upgrades, tools: { fast_stream: 2 } },
    };
    expect(effectiveAutoPromptIntervalSec(fastStream)).toBeCloseTo(0.45 / 1.4, 5);

    const yoloOn: GameState = {
      ...agent,
      upgrades: {
        ...agent.upgrades,
        toggles: { ...agent.upgrades.toggles, yoloMode: true },
      },
    };
    expect(effectiveAutoPromptIntervalSec(yoloOn)).toBeCloseTo(
      0.45 / ACT23_TUNING.yolo.speedMultiplier,
      5,
    );

    const flowOn: GameState = {
      ...reasoning,
      flow: { ...reasoning.flow, activeRemainingSec: seconds(8) },
    };
    expect(effectiveAutoPromptIntervalSec(flowOn)).toBeCloseTo(
      0.8 / EVENTS_TUNING.flow.speedMultiplier,
      5,
    );

    const goldenOn: GameState = {
      ...reasoning,
      events: {
        ...reasoning.events,
        activeEvent: {
          kind: "golden_prompt",
          id: "gp-auto",
          phase: "active",
          remainingSec: seconds(8),
          durationSec: seconds(10),
          speedMultiplier: EVENTS_TUNING.goldenPrompt.speedMultiplier,
        },
      },
    };
    expect(effectiveAutoPromptIntervalSec(goldenOn)).toBe(ACT23_TUNING.autoPrompt.minIntervalSec);

    const maxed: GameState = {
      ...stateWithModel("quill-2-turbo"),
      upgrades: {
        ...agent.upgrades,
        tools: { fast_stream: 14 },
        toggles: { yoloMode: true, fridayDeploys: false },
      },
      flow: { ...agent.flow, activeRemainingSec: seconds(10) },
    };
    expect(effectiveAutoPromptIntervalSec(maxed)).toBe(ACT23_TUNING.autoPrompt.minIntervalSec);
  });
});
