import { describe, expect, it } from "vitest";
import { CORE_TUNING } from "../core/content/events";
import type { PullRequest } from "../core/domain-types";
import { createInitialState } from "../core/state";
import { dollars, ratio, seconds, tokens, users } from "../core/units";
import { buildDesktopOpsModel } from "./desktop-ops";

function makePr(overrides: Partial<PullRequest> = {}): PullRequest {
  return {
    id: "pr-1",
    ticketId: "t1-button-blue",
    stage: "ci",
    status: "active",
    stageRemainingSec: seconds(5),
    stageDurationSec: seconds(8),
    ciChecksPassed: 2,
    ciChecksTotal: 4,
    reviewer: "priya",
    commitHashes: ["abc1234"],
    bugs: [],
    bounce: null,
    ...overrides,
  };
}

describe("desktop-ops: left-rail telemetry model", () => {
  it("reports calm idle defaults at second zero", () => {
    const model = buildDesktopOpsModel(createInitialState(1));
    expect(model.prs).toEqual([]);
    expect(model.totalPrs).toBe(0);
    expect(model.capacityTone).toBe("ok");
    expect(model.bugsTone).toBe("ok");
    expect(model.bugsText).toBe("0 latent bugs");
    expect(model.arrPerMinText).toBe("$0/min");
    expect(model.isEarning).toBe(false);
    expect(model.modelName).toBe("Tab-complete");
    expect(model.flow.isReady).toBe(false);
  });

  it("prioritizes bounced and manual-action PRs with quick commands", () => {
    const base = createInitialState(1);
    const moving = makePr({ id: "pr-1", stage: "ci", status: "active" });
    const mergeReady = makePr({ id: "pr-2", stage: "merge", status: "waiting_manual" });
    const bounced = makePr({
      id: "pr-3",
      stage: "ci",
      status: "bounced",
      bounce: { caughtBy: "ci", isFlaky: false, bugType: "off_by_one" },
    });
    const state = {
      ...base,
      currencies: { ...base.currencies, tokens: CORE_TUNING.pipeline.bouncedPrFixTokenCost },
      pipeline: { ...base.pipeline, pullRequests: [moving, mergeReady, bounced] },
    };
    const model = buildDesktopOpsModel(state);
    expect(model.prs.map((p) => p.id)).toEqual(["pr-3", "pr-2", "pr-1"]);
    expect(model.prs[0]?.tone).toBe("bounced");
    expect(model.prs[0]?.action).toEqual({
      label: "Fix",
      command: { type: "FixBouncedPr", prId: "pr-3" },
    });
    expect(model.prs[1]?.tone).toBe("action");
    expect(model.prs[1]?.action).toEqual({
      label: "Merge",
      command: { type: "ManualAdvancePr", prId: "pr-2" },
    });
    expect(model.prs[2]?.action).toBeNull();
  });

  it("hides Fix action when tokens are below bounced-PR fix cost", () => {
    const base = createInitialState(1);
    const bounced = makePr({
      id: "pr-9",
      status: "bounced",
      bounce: { caughtBy: "priya", isFlaky: false, bugType: "null_check" },
    });
    const state = {
      ...base,
      currencies: { ...base.currencies, tokens: tokens(0) },
      pipeline: { ...base.pipeline, pullRequests: [bounced] },
    };
    const model = buildDesktopOpsModel(state);
    expect(model.prs[0]?.action).toBeNull();
    expect(model.prs[0]?.status).toBe("Bug caught by Priya");
  });

  it("computes capacity warnings, latent bug tones, ARR/min, swarm lanes, and Flow readiness", () => {
    const base = createInitialState(1);
    const state = {
      ...base,
      product: { ...base.product, users: users(200), dollarsPerSec: dollars(2) },
      prod: {
        ...base.prod,
        latentBugs: [
          {
            id: "b1",
            bugType: "off_by_one" as const,
            severity: "minor" as const,
            ticketId: "t1",
            introducedAtSec: seconds(20),
          },
        ],
      },
      flow: { ...base.flow, meter: ratio(1) },
      swarmLaneCount: 4,
    };
    const model = buildDesktopOpsModel(state);
    expect(model.capacityTone).toBe("warn");
    expect(model.bugsTone).toBe("warn");
    expect(model.bugsText).toBe("1 latent bug");
    expect(model.arrPerMinText).toBe("+$120/min");
    expect(model.isEarning).toBe(true);
    expect(model.swarmLanesText).toBe("×4");
    expect(model.flow.isReady).toBe(true);
  });
});
