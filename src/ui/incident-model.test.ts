import { describe, expect, it } from "vitest";
import type { IncidentState } from "../core/domain-types";
import { createInitialState } from "../core/state";
import { lessons, seconds, xp } from "../core/units";
import {
  LOG_KIND_LABEL,
  LOG_ROW_STATE_LABEL,
  activeIncident,
  findIncidentResolved,
  logKind,
  logRowState,
  logSummary,
  matchProgressRatio,
  matchProgressText,
  mttrClock,
  resolutionSummary,
  splitOnErrorCode,
} from "./incident-model";

const incident: IncidentState = {
  kind: "incident",
  id: "inc-1",
  bugId: "bug-1",
  ticketId: "t-01-blue-button",
  bugType: "null_check",
  severity: "minor",
  errorCode: "ERR_NULL_DEREF",
  startedAtSec: seconds(10),
  elapsedSec: seconds(42.7),
  logLines: [],
  matchedCount: 1,
  requiredMatches: 2,
  phase: "triage",
};

describe("incident model", () => {
  it("finds the active incident only for incident events", () => {
    const base = createInitialState(1);
    expect(activeIncident(base)).toBeNull();
    const withIncident = { ...base, events: { ...base.events, activeEvent: incident } };
    expect(activeIncident(withIncident)?.id).toBe("inc-1");
  });

  it("derives tapped row states with a spoken label for each", () => {
    const line = { index: 0, text: "x", isRootCause: true, tapped: false };
    expect(logRowState(line)).toBe("idle");
    expect(logRowState({ ...line, tapped: true })).toBe("matched");
    expect(logRowState({ ...line, tapped: true, isRootCause: false })).toBe("wrong");
    expect(LOG_ROW_STATE_LABEL.wrong).not.toBe("");
  });

  it("badges each row by structured kind, falling back to the text's level prefix", () => {
    const base = { index: 0, isRootCause: false, tapped: false };
    expect(logKind({ ...base, text: "whatever", kind: "stack" })).toBe("stack");
    expect(logKind({ ...base, text: "ERROR [X] boom" })).toBe("error");
    expect(logKind({ ...base, text: "WARN  slow query" })).toBe("warn");
    expect(logKind({ ...base, text: "DEBUG [DB] pool idle=14" })).toBe("info");
    expect(logKind({ ...base, text: "  at submitClaim (claims.ts:42)" })).toBe("stack");
    expect(LOG_KIND_LABEL.error).toBe("ERROR");
  });

  it("keeps rows to one concise summary line", () => {
    const base = { index: 0, isRootCause: false, tapped: false };
    expect(logSummary({ ...base, text: "INFO  [HTTP] GET /healthz 200" })).toBe(
      "[HTTP] GET /healthz 200",
    );
    expect(
      logSummary({ ...base, text: "ERR upstream=very/long/url", summary: "Upstream timeout" }),
    ).toBe("Upstream timeout");
  });

  it("splits a log line around the first error code", () => {
    expect(splitOnErrorCode("ERROR [ERR_X] boom ERR_X", "ERR_X")).toEqual({
      before: "ERROR [",
      match: "ERR_X",
      after: "] boom ERR_X",
    });
    expect(splitOnErrorCode("no code here", "ERR_X")).toEqual({
      before: "no code here",
      match: "",
      after: "",
    });
    expect(splitOnErrorCode("anything", "").match).toBe("");
  });

  it("formats match progress and clamps the ratio", () => {
    expect(matchProgressText(1, 2)).toBe("1/2 matched");
    expect(matchProgressRatio(1, 2)).toBe(0.5);
    expect(matchProgressRatio(5, 2)).toBe(1);
    expect(matchProgressRatio(0, 0)).toBe(1);
    expect(matchProgressRatio(-1, 2)).toBe(0);
  });

  it("floors the MTTR clock", () => {
    expect(mttrClock(42.7)).toBe("0:42");
    expect(mttrClock(-3)).toBe("0:00");
    expect(mttrClock(61)).toBe("1:01");
  });

  it("builds a resolution summary and finds the last resolved event", () => {
    const resolved = {
      type: "IncidentResolved",
      incidentId: "inc-1",
      resolution: "hotfix",
      tier: "S",
      lessonsEarned: lessons(4),
      xpEarned: xp(30),
    } as const;
    const summary = resolutionSummary(resolved);
    expect(summary.tier).toBe("S");
    expect(summary.lessonsText).toBe("+4 Lessons");
    expect(summary.xpText).toBe("+30 XP");
    expect(summary.outcome).toContain("Hotfix");
    expect(findIncidentResolved([{ type: "FlowStateEnded" }, resolved])).toBe(resolved);
    expect(findIncidentResolved([{ type: "FlowStateEnded" }])).toBeNull();
  });
});
