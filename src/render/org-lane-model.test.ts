import { describe, expect, it } from "vitest";
import type { OrgLaneSnapshot } from "../core/selectors/v6-selectors";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { buildLaneTiles, laneTile } from "./org-lane-model";

function lane(patch: Partial<OrgLaneSnapshot> = {}): OrgLaneSnapshot {
  return {
    laneId: "lane-0",
    laneIndex: 0,
    agentName: "Quill-Alpha",
    fileName: "api/water.ts",
    snippetLines: [],
    progress01: 0.65,
    status: "streaming",
    hasConflict: false,
    ...patch,
  };
}

describe("org-lane-model", () => {
  it("shows tier emblem + Lane N without redundant agent name across lane, idle, and conflict tiles", () => {
    const coding = laneTile(lane({ status: "streaming", progress01: 0.65 }), "flagship");
    expect(coding).toMatchObject({
      kind: "lane",
      tone: "coding",
      iconId: "tier-flagship",
      agent: "Lane 1",
      statusWord: "coding",
      file: "api/water.ts",
      progress: "0.650",
    });

    const idle = laneTile(lane({ status: "idle", laneIndex: 2, progress01: 0 }), "heavy");
    expect(idle).toMatchObject({
      kind: "idle",
      tone: "idle",
      iconId: "tier-heavy",
      agent: "Lane 3",
      statusWord: "Idle · Prompt",
      file: "",
    });
    expect(idle.ariaLabel).toContain("Lane 3 idle");

    const conflict = laneTile(lane({ status: "streaming", hasConflict: true, laneIndex: 1 }));
    expect(conflict).toMatchObject({
      kind: "conflict",
      tone: "conflict",
      agent: "Lane 2",
      statusWord: "CONFLICT",
      file: "Tap · api/water.ts",
    });
    expect(conflict.ariaLabel).toContain("Lane 2 merge conflict");
  });

  it("derives the tier emblem iconId from state.model.activeModelId in buildLaneTiles", () => {
    const base = createInitialState(5);
    const act3: GameState = {
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior" },
      model: { ...base.model, activeModelId: "quill-swarm" },
      swarmLaneCount: 2,
    };
    const tiles = buildLaneTiles(act3);
    expect(tiles).toHaveLength(2);
    expect(tiles[0]?.iconId).toBe("tier-flagship");
    expect(tiles[0]?.agent).toBe("Lane 1");
    expect(tiles[1]?.agent).toBe("Lane 2");
  });

  it("clamps non-finite and out-of-range progress cleanly", () => {
    expect(laneTile(lane({ progress01: Number.NaN })).progress).toBe("0.000");
    expect(laneTile(lane({ progress01: 2.5 })).progress).toBe("1.000");
    expect(laneTile(lane({ progress01: -0.4 })).progress).toBe("0.000");
  });
});
