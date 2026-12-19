import { describe, expect, it } from "vitest";
import type { OrgLaneSnapshot } from "../core/selectors/v6-selectors";
import {
  ArrSampler,
  SPARK_SAMPLES,
  arrRatePerSec,
  sparkAriaLabel,
  sparkPoints,
} from "./arr-sparkline";
import { laneTile } from "./org-lane-model";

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
  it("maps streaming, reviewing, shipping, idle and conflict lanes to their tile kind, tone and labels", () => {
    const coding = laneTile(lane({ status: "streaming", progress01: 0.65 }));
    expect(coding).toMatchObject({
      kind: "lane",
      tone: "coding",
      statusWord: "coding",
      file: "api/water.ts",
      progress: "0.650",
    });

    const idle = laneTile(lane({ status: "idle", laneIndex: 2, progress01: 0 }));
    expect(idle).toMatchObject({
      kind: "idle",
      tone: "idle",
      statusWord: "Idle · Prompt",
      file: "",
    });
    expect(idle.ariaLabel).toContain("Lane 3 idle");

    const conflict = laneTile(lane({ status: "streaming", hasConflict: true, laneIndex: 1 }));
    expect(conflict).toMatchObject({
      kind: "conflict",
      tone: "conflict",
      statusWord: "CONFLICT · tap to resolve",
    });
    expect(conflict.ariaLabel).toContain("Lane 2 merge conflict");
  });

  it("clamps non-finite and out-of-range progress cleanly", () => {
    expect(laneTile(lane({ progress01: Number.NaN })).progress).toBe("0.000");
    expect(laneTile(lane({ progress01: 2.5 })).progress).toBe("1.000");
    expect(laneTile(lane({ progress01: -0.4 })).progress).toBe("0.000");
  });
});

describe("arr-sparkline helpers", () => {
  it("samples at >= 1s game-time steps, caps at SPARK_SAMPLES, and formats points, rate and aria-label", () => {
    const sampler = new ArrSampler();
    expect(sampler.push(0, 100)).toBe(true);
    expect(sampler.push(0.5, 110)).toBe(false);
    expect(sampler.push(1.0, 150)).toBe(true);
    expect(arrRatePerSec(sampler.values())).toBe(50);
    expect(sparkPoints([100, 100], 100, 20)).toBe("0.0,10.0 100.0,10.0");
    expect(sparkPoints([100, 200], 100, 20)).toBe("0.0,20.0 100.0,0.0");
    expect(sparkAriaLabel([100, 150])).toContain("up 50 percent");

    for (let sec = 2; sec <= SPARK_SAMPLES + 10; sec += 1) {
      sampler.push(sec, sec * 10);
    }
    expect(sampler.values()).toHaveLength(SPARK_SAMPLES);
  });
});
