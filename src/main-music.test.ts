import { describe, expect, it } from "vitest";
import type { ActNumber } from "./core/domain-types";
import { createInitialState } from "./core/state";
import type { GameState } from "./core/state";
import { seconds } from "./core/units";
import { createMusicStateDriver, resolveMusicMood } from "./main-music";
import type { MusicTarget } from "./main-music";
import type { MusicMood } from "./platform/audio-music-types";

function withIncident(base: GameState): GameState {
  return {
    ...base,
    events: {
      ...base.events,
      activeEvent: {
        kind: "incident",
        id: "inc-1",
        bugId: "bug-1",
        ticketId: "t_01_button",
        bugType: "off_by_one",
        severity: "critical",
        errorCode: "ERR_500",
        startedAtSec: seconds(10),
        elapsedSec: seconds(0),
        logLines: [],
        matchedCount: 0,
        requiredMatches: 3,
        phase: "triage",
      },
    },
  };
}

function withBoss(base: GameState, awaitFinaleChoice = false): GameState {
  return {
    ...base,
    boss: {
      bossId: awaitFinaleChoice ? "act3_the_pr" : "act1_demo",
      act: awaitFinaleChoice ? 3 : 1,
      minigameKind: awaitFinaleChoice ? "the_pr_finale" : "live_demo_sprint",
      startedAtSec: seconds(20),
      remainingSec: seconds(30),
      durationSec: seconds(45),
      stage: 1,
      totalStages: 1,
      progress: 0,
      target: 5,
      awaitFinaleChoice,
    },
  };
}

function withConflict(base: GameState): GameState {
  return {
    ...base,
    mergeConflict: {
      id: "mc-1",
      laneA: 0,
      laneB: 1,
      filePath: "src/app.ts",
      oursSnippet: "a",
      theirsSnippet: "b",
      correctSide: "ours",
      createdAtSec: seconds(10),
      remainingSec: seconds(15),
      durationSec: seconds(20),
    },
  };
}

function withFlow(base: GameState, remainingSec = 12): GameState {
  return {
    ...base,
    flow: {
      ...base.flow,
      activeRemainingSec: seconds(remainingSec),
      durationSec: seconds(20),
    },
  };
}

function withGoldenPrompt(base: GameState, phase: "drifting" | "active"): GameState {
  return {
    ...base,
    events: {
      ...base.events,
      activeEvent: {
        kind: "golden_prompt",
        id: "gp-1",
        phase,
        remainingSec: seconds(10),
        durationSec: seconds(15),
        speedMultiplier: 3,
      },
    },
  };
}

describe("main-music GameState mapping", () => {
  it("resolves normal, flow, golden-prompt burst, and minigame moods with correct priority", () => {
    const base = createInitialState(1);
    expect(resolveMusicMood(base)).toBe("normal");
    expect(resolveMusicMood(withGoldenPrompt(base, "drifting"))).toBe("normal");
    expect(resolveMusicMood(withGoldenPrompt(base, "active"))).toBe("flow");
    expect(resolveMusicMood(withFlow(base, 15))).toBe("flow");

    expect(resolveMusicMood(withIncident(base))).toBe("minigame");
    expect(resolveMusicMood(withBoss(base, false))).toBe("minigame");
    expect(resolveMusicMood(withBoss(base, true))).toBe("minigame");
    expect(resolveMusicMood(withConflict(base))).toBe("minigame");

    // Minigame ducking takes priority over active Flow State so minigame SFX stay crisp.
    expect(resolveMusicMood(withIncident(withFlow(base, 18)))).toBe("minigame");
    expect(resolveMusicMood(withConflict(withFlow(base, 18)))).toBe("minigame");
  });

  it("drives MusicEngine only when act or mood changes (zero work on unchanged ticks)", () => {
    const actCalls: ActNumber[] = [];
    const moodCalls: MusicMood[] = [];
    const target: MusicTarget = {
      setAct: (act) => void actCalls.push(act),
      setMood: (mood) => void moodCalls.push(mood),
    };
    const drive = createMusicStateDriver(target);

    const act1Normal = createInitialState(2);
    drive(act1Normal);
    drive(act1Normal);
    drive(act1Normal);
    expect(actCalls).toEqual([1]);
    expect(moodCalls).toEqual(["normal"]);

    // Mood changes without act change
    const act1Flow = withFlow(act1Normal, 10);
    drive(act1Flow);
    drive(act1Flow);
    expect(actCalls).toEqual([1]);
    expect(moodCalls).toEqual(["normal", "flow"]);

    // Act changes without mood change
    const act2Flow: GameState = { ...act1Flow, clock: { ...act1Flow.clock, act: 2 } };
    drive(act2Flow);
    drive(act2Flow);
    expect(actCalls).toEqual([1, 2]);
    expect(moodCalls).toEqual(["normal", "flow"]);

    // Both change simultaneously
    const act3Boss = withBoss({ ...act1Normal, clock: { ...act1Normal.clock, act: 3 } }, true);
    drive(act3Boss);
    expect(actCalls).toEqual([1, 2, 3]);
    expect(moodCalls).toEqual(["normal", "flow", "minigame"]);
  });
});
