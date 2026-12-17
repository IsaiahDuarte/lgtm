import { describe, expect, it } from "vitest";
import type { PullRequest } from "../core/domain-types";
import { seconds } from "../core/units";
import { getStoryTicketsForAct } from "../core/content/catalog";
import {
  columnForStage,
  formatShortDuration,
  pickActionPrId,
  prNumber,
  prNumberOf,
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

describe("formatting helpers", () => {
  it("numbers a PR after its ticket, else the id's digits", () => {
    const ticket = getStoryTicketsForAct(1)[0];
    const n = String(ticket?.number ?? "");
    expect(prNumberOf(makePr({ ticketId: ticket?.id ?? "" }))).toBe(n);
    expect(prNumber("pr-12", `${ticket?.id ?? ""}#4`)).toBe(n);
    expect(prNumber("pr-12", "unknown")).toBe("12");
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
