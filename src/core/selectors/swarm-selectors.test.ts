import { describe, expect, it } from "vitest";
import type { EditorHunk, PullRequest } from "../domain-types";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { ratio, seconds } from "../units";
import { getSwarmLanesSnapshot } from "./swarm-selectors";

function makeLaneHunk(
  id: string,
  laneIndex: number,
  status: EditorHunk["status"],
  progress: number,
): EditorHunk {
  return {
    id,
    laneIndex,
    ticketId: "t3-11-swarm-lanes",
    templateId: "ht-act3-swarm-1",
    filePath: `src/swarm/lane${String(laneIndex + 1)}.ts`,
    lines: [
      { lineNumber: 1, kind: "context", text: "export async function syncPlant() {" },
      { lineNumber: 2, kind: "add", text: "  const plant = await db.plant.findFirst();" },
      { lineNumber: 3, kind: "add", text: "  return plant?.nickname ?? 'Fern';" },
      { lineNumber: 4, kind: "context", text: "}" },
    ],
    status,
    streamProgress: ratio(progress),
    bug: null,
    reviewedByPlayer: false,
    createdAtSec: seconds(0),
  };
}

function makeShippingPr(id: string): PullRequest {
  return {
    id,
    ticketId: "t3-01-landing-page",
    commitHashes: ["abc1234"],
    stage: "ci",
    stageDurationSec: seconds(8),
    stageRemainingSec: seconds(2),
    status: "active",
    ciChecksPassed: 3,
    ciChecksTotal: 4,
    bugs: [],
    reviewer: "bot",
    bounce: null,
  };
}

describe("Phase 4 Act 3 Quill Swarm per-lane snapshots", () => {
  it("returns empty array before Quill Swarm unlocks (swarmLaneCount < 2)", () => {
    const base = createInitialState(95);
    expect(getSwarmLanesSnapshot(base)).toEqual([]);
  });

  it("derives 2-4 deterministic live SwarmLaneSnapshot objects covering streaming, reviewing, shipping, and idle", () => {
    const base = createInitialState(96);
    const swarmState: GameState = {
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior" },
      sprint: { ...base.sprint, activeTicketId: "t3-11-swarm-lanes" },
      swarmLaneCount: 6,
      editor: {
        ...base.editor,
        hunks: [makeLaneHunk("h-0", 0, "streaming", 0.5), makeLaneHunk("h-1", 1, "pending", 1)],
      },
      pipeline: {
        ...base.pipeline,
        pullRequests: [makeShippingPr("pr-a"), makeShippingPr("pr-b"), makeShippingPr("pr-c")],
      },
    };

    const lanes = getSwarmLanesSnapshot(swarmState);
    expect(lanes).toHaveLength(4);
    expect(lanes.map((l) => l.laneId)).toEqual(["lane-1", "lane-2", "lane-3", "lane-4"]);
    expect(lanes.map((l) => l.agentName)).toEqual([
      "Teraflop-Alpha",
      "Teraflop-Beta",
      "Teraflop-Gamma",
      "Teraflop-Delta",
    ]);

    expect(lanes[0]?.status).toBe("streaming");
    expect(lanes[0]?.fileName).toBe("lane1.ts");
    expect(lanes[0]?.progress01).toBeCloseTo(0.5);
    expect(lanes[0]?.snippetLines).toHaveLength(2);

    expect(lanes[1]?.status).toBe("reviewing");
    expect(lanes[1]?.fileName).toBe("lane2.ts");
    expect(lanes[1]?.progress01).toBe(1);
    expect(lanes[1]?.snippetLines).toHaveLength(4);

    expect(lanes[2]?.status).toBe("shipping");
    expect(lanes[2]?.progress01).toBeCloseTo(0.75);

    expect(lanes[3]?.status).toBe("idle");
    expect(lanes[3]?.progress01).toBe(0);
    expect(lanes[3]?.snippetLines.length).toBeGreaterThan(0);

    // Deterministic across repeated calls
    expect(getSwarmLanesSnapshot(swarmState)).toEqual(lanes);
  });
});
