import { describe, expect, it } from "vitest";
import type { ActiveBossState } from "../core/domain-types";
import { seconds } from "../core/units";
import { bossStageItems } from "./takeover-boss";

function sev1Boss(stage: number, progress: number, target = 9): ActiveBossState {
  return {
    bossId: "act2_3am_sev1",
    act: 2,
    minigameKind: "multi_stage_sev1",
    startedAtSec: seconds(0),
    remainingSec: seconds(40),
    durationSec: seconds(55),
    stage,
    totalStages: 3,
    progress,
    target,
    awaitFinaleChoice: false,
  };
}

describe("bossStageItems", () => {
  it("builds a 3-stage vertical checklist with active progress, mono log line, and locked upcoming stages", () => {
    const items = bossStageItems(sev1Boss(1, 3));
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({
      stage: 1,
      title: "Stage 1 · DB failover",
      state: "active",
      statusText: "3/9",
    });
    expect(items[0]?.logLine).toContain("claims-api");
    expect(items[1]).toEqual({
      stage: 2,
      title: "Stage 2 · Flush bad cache",
      state: "locked",
      statusText: "Locked",
      logLine: null,
    });
    expect(items[2]).toEqual({
      stage: 3,
      title: "Stage 3 · Drain pager queue",
      state: "locked",
      statusText: "Locked",
      logLine: null,
    });
  });

  it("marks earlier stages done and advances the active log line on later stages", () => {
    const items = bossStageItems(sev1Boss(2, 5));
    expect(items[0]).toMatchObject({ state: "done", statusText: "Done", logLine: null });
    expect(items[1]).toMatchObject({ state: "active", statusText: "5/9" });
    expect(items[1]?.logLine).toContain("redis");
    expect(items[2]).toMatchObject({ state: "locked", statusText: "Locked", logLine: null });
  });
});
