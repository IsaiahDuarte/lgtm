import { describe, expect, it } from "vitest";
import type { PullRequest } from "../core/domain-types";
import { seconds } from "../core/units";
import {
  buildStageColumns,
  bugLabel,
  columnForStage,
  describePr,
  describeShipped,
  formatShortDuration,
  pickActionPrId,
  prNumber,
} from "./pipeline-model";

function makePr(overrides: Partial<PullRequest> = {}): PullRequest {
  return {
    id: "pr-44",
    ticketId: "t-01-blue-button",
    commitHashes: ["a3f9c1e"],
    stage: "ci",
    stageRemainingSec: seconds(12),
    stageDurationSec: seconds(20),
    status: "active",
    ciChecksPassed: 3,
    ciChecksTotal: 5,
    bugs: [],
    reviewer: "none",
    bounce: null,
    ...overrides,
  };
}

describe("pipeline columns", () => {
  it("draws the core deploy stage in the Prod column", () => {
    expect(columnForStage("deploy")).toBe("prod");
    expect(columnForStage("ci")).toBe("ci");
  });

  it("shows one lead PR per column and counts the overflow", () => {
    const prs = [
      makePr({ id: "pr-1" }),
      makePr({ id: "pr-2" }),
      makePr({ id: "pr-3", stage: "deploy" }),
    ];
    const columns = buildStageColumns(prs);
    expect(columns.map((column) => column.column.id)).toEqual(["ci", "review", "merge", "prod"]);
    expect(columns[0]?.lead?.id).toBe("pr-1");
    expect(columns[0]?.extraCount).toBe(1);
    expect(columns[1]?.lead).toBeNull();
    expect(columns[3]?.lead?.id).toBe("pr-3");
  });

  it("puts a tappable PR in front of a moving one", () => {
    const prs = [makePr({ id: "pr-1" }), makePr({ id: "pr-2", status: "bounced" })];
    expect(buildStageColumns(prs)[0]?.lead?.id).toBe("pr-2");
  });

  it("gives the accent to the furthest-along PR waiting for a tap", () => {
    const prs = [
      makePr({ id: "pr-1", stage: "merge", status: "waiting_manual" }),
      makePr({ id: "pr-2", stage: "deploy", status: "waiting_manual" }),
      makePr({ id: "pr-3", stage: "deploy" }),
    ];
    expect(pickActionPrId(prs)).toBe("pr-2");
    expect(pickActionPrId([makePr()])).toBeNull();
  });
});

describe("describePr", () => {
  it("reads CI progress as ticks and a test count", () => {
    const display = describePr(makePr(), false);
    expect(display.idText).toBe("#44");
    expect(display.statusText).toBe("3/5 tests");
    expect(display.ticksPassed).toBe(3);
    expect(display.ticksTotal).toBe(5);
    expect(display.ariaLabel).toBe("PR 44 in CI, 3 of 5 tests passed");
    expect(display.command).toBeNull();
  });

  it("shows Priya's avatar and the time left in review", () => {
    const display = describePr(makePr({ stage: "review", reviewer: "priya" }), false);
    expect(display.showPriya).toBe(true);
    expect(display.statusText).toBe("0:12");
    expect(display.ariaLabel).toBe("PR 44 in review by Priya, 12 seconds left");
  });

  it("asks for a merge tap and dispatches ManualAdvancePr", () => {
    const display = describePr(makePr({ stage: "merge", status: "waiting_manual" }), true);
    expect(display.tone).toBe("action");
    expect(display.statusText).toBe("Tap merge");
    expect(display.ariaLabel).toBe("Merge PR 44");
    expect(display.command).toEqual({ type: "ManualAdvancePr", prId: "pr-44" });
  });

  it("keeps a second waiting PR tappable but without the accent", () => {
    const display = describePr(makePr({ stage: "deploy", status: "waiting_manual" }), false);
    expect(display.tone).toBe("plain");
    expect(display.statusText).toBe("Tap deploy");
  });

  it("offers a fix for a bounced PR and names the bug", () => {
    const pr = makePr({
      status: "bounced",
      bounce: { bugType: "off_by_one", caughtBy: "ci", isFlaky: false },
    });
    const display = describePr(pr, false);
    expect(display.tone).toBe("bounced");
    expect(display.iconId).toBe("x");
    expect(display.statusText).toBe("Fix · Off-by-one");
    expect(display.ariaLabel).toBe("PR 44 bounced: off-by-one caught in CI. Tap to fix.");
    expect(display.command).toEqual({ type: "FixBouncedPr", prId: "pr-44" });
  });

  it("distinguishes a flaky CI bounce from a real bug", () => {
    const pr = makePr({
      status: "bounced",
      bounce: { bugType: null, caughtBy: "ci", isFlaky: true },
    });
    const display = describePr(pr, false);
    expect(display.tone).toBe("bounced");
    expect(display.statusText).toBe("Retry · Flaky CI");
    expect(display.ariaLabel).toBe("PR 44 bounced by flaky CI. Tap to retry.");
    expect(display.command).toEqual({ type: "FixBouncedPr", prId: "pr-44" });
  });

  it("tolerates a bounce without bug details", () => {
    const display = describePr(makePr({ status: "bounced" }), false);
    expect(display.statusText).toBe("Fix · Bug");
  });

  it("flips a shipped PR to a check and no command", () => {
    const display = describeShipped("pr-41");
    expect(display.tone).toBe("shipped");
    expect(display.statusText).toBe("Shipped");
    expect(display.ariaLabel).toBe("PR 41 shipped to prod");
    expect(display.command).toBeNull();
  });
});

describe("formatting helpers", () => {
  it("labels bug types and a null bug type", () => {
    expect(bugLabel("n_plus_one")).toBe("N+1 query");
    expect(bugLabel(null)).toBe("Bug");
  });

  it("extracts a display number from a PR id", () => {
    expect(prNumber("pr-12")).toBe("12");
    expect(prNumber("draft")).toBe("draft");
  });

  it("formats remaining seconds as m:ss rounded up", () => {
    expect(formatShortDuration(0)).toBe("0:00");
    expect(formatShortDuration(4.2)).toBe("0:05");
    expect(formatShortDuration(75)).toBe("1:15");
    expect(formatShortDuration(-3)).toBe("0:00");
  });
});
