import { describe, expect, it } from "vitest";
import type { BugType, HunkBug, PullRequest } from "../domain-types";
import { createInitialState } from "../state";
import { step } from "../step";
import { seconds } from "../units";

function makeBug(bugType: BugType, id = "bug-1"): HunkBug {
  return { id, bugType, severity: "minor", lineIndex: 0, tell: "test tell" };
}

function makePr(overrides: Partial<PullRequest> = {}): PullRequest {
  return {
    id: "pr-1",
    ticketId: "t-01-blue-button",
    commitHashes: ["a1b2c3d"],
    stage: "ci",
    stageDurationSec: seconds(4),
    stageRemainingSec: seconds(4),
    status: "active",
    ciChecksPassed: 0,
    ciChecksTotal: 4,
    bugs: [],
    reviewer: "priya",
    bounce: null,
    ...overrides,
  };
}

import { advanceSprintOnPrOpen } from "./ship";

describe("CI stage checks and Priya vs bot/none review rules", () => {
  it("evaluates CI coverage/sometimes/never modes and partial CI progress ticks", () => {
    const withCi = {
      ...createInitialState(9),
      upgrades: {
        ...createInitialState(9).upgrades,
        tools: { ci_pipeline: 1 },
        skills: { flaky_retry: 1, unit_tests: 5 },
      },
    };

    let caughtCoverage = false;
    let caughtSometimes = false;
    for (let seed = 1; seed <= 30; seed += 1) {
      const s = { ...withCi, rng: createInitialState(seed).rng };
      const r1 = step(
        {
          ...s,
          pipeline: { ...s.pipeline, pullRequests: [makePr({ bugs: [makeBug("off_by_one")] })] },
        },
        { type: "Tick", dt: seconds(5) },
      );
      if (r1.events.some((e) => e.type === "PrBounced" && e.caughtBy === "ci"))
        caughtCoverage = true;
      const r2 = step(
        {
          ...s,
          pipeline: { ...s.pipeline, pullRequests: [makePr({ bugs: [makeBug("missing_await")] })] },
        },
        { type: "Tick", dt: seconds(5) },
      );
      if (r2.events.some((e) => e.type === "PrBounced" && e.caughtBy === "ci"))
        caughtSometimes = true;
    }
    expect(caughtCoverage).toBe(true);
    expect(caughtSometimes).toBe(true);

    const neverCi = step(
      {
        ...withCi,
        pipeline: {
          ...withCi.pipeline,
          pullRequests: [makePr({ bugs: [makeBug("type_escape")] })],
        },
      },
      { type: "Tick", dt: seconds(5) },
    );
    expect(neverCi.state.pipeline.pullRequests[0]?.stage).toBe("review");

    const halfCi = step(
      { ...withCi, pipeline: { ...withCi.pipeline, pullRequests: [makePr()] } },
      { type: "Tick", dt: seconds(2) },
    );
    expect(halfCi.state.pipeline.pullRequests[0]?.ciChecksPassed).toBe(2);
  });

  it("enforces requiresSeniorReview for n_plus_one across priya, bot, and none reviewers", () => {
    let priyaCaught = false;
    for (let seed = 1; seed <= 15; seed += 1) {
      const s = {
        ...createInitialState(seed),
        pipeline: {
          ...createInitialState(seed).pipeline,
          pullRequests: [
            makePr({
              stage: "review",
              stageRemainingSec: seconds(1),
              bugs: [makeBug("n_plus_one")],
              reviewer: "priya",
            }),
          ],
        },
      };
      const res = step(s, { type: "Tick", dt: seconds(2) });
      if (res.events.some((e) => e.type === "PrBounced" && e.caughtBy === "priya")) {
        priyaCaught = true;
        break;
      }
    }
    expect(priyaCaught).toBe(true);

    const botReview = step(
      {
        ...createInitialState(10),
        pipeline: {
          ...createInitialState(10).pipeline,
          pullRequests: [
            makePr({
              stage: "review",
              stageRemainingSec: seconds(1),
              bugs: [makeBug("n_plus_one")],
              reviewer: "bot",
            }),
          ],
        },
      },
      { type: "Tick", dt: seconds(2) },
    );
    expect(botReview.state.pipeline.pullRequests[0]?.stage).toBe("merge");

    const noneReview = step(
      {
        ...createInitialState(11),
        pipeline: {
          ...createInitialState(11).pipeline,
          pullRequests: [
            makePr({
              stage: "review",
              stageRemainingSec: seconds(1),
              bugs: [makeBug("off_by_one")],
              reviewer: "none",
            }),
          ],
        },
      },
      { type: "Tick", dt: seconds(2) },
    );
    expect(noneReview.state.pipeline.pullRequests[0]?.stage).toBe("merge");
  });

  it("appends authored filler tickets cleanly when advancing past the last story ticket", () => {
    const base = createInitialState(12);
    const atLast = {
      ...base,
      sprint: { ...base.sprint, backlogIndex: base.sprint.backlogOrder.length - 1 },
    };
    const nextSprint = advanceSprintOnPrOpen(atLast);
    expect(nextSprint.activeTicketId).toMatch(/^t-filler-.*#/);
    expect(nextSprint.backlogOrder.length).toBe(base.sprint.backlogOrder.length + 1);
  });
});
