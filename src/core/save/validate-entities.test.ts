import { describe, expect, it } from "vitest";
import { createInitialState } from "../state";
import {
  validateCodeLine,
  validateEditorHunk,
  validateHunkBug,
  validateQueuedReviewItem,
} from "./validate-entities";
import {
  validateActiveEvent,
  validateJobHopOffer,
  validatePendingWarning,
} from "./validate-events";
import {
  validateGitCommit,
  validateLatentBug,
  validatePullRequest,
  validateRolledBackTicket,
} from "./validate-pipeline";
import { validateGameState } from "./validate-state";

function expectEachFieldRejected(
  valid: Record<string, unknown>,
  badFields: Record<string, unknown>,
  validate: (raw: unknown) => { readonly ok: boolean },
): void {
  expect(validate("not-an-object").ok).toBe(false);
  for (const [key, badValue] of Object.entries(badFields)) {
    expect(validate({ ...valid, [key]: badValue }).ok, `expected ${key} to fail`).toBe(false);
  }
}

describe("entity, pipeline, and event field-level validation", () => {
  const validLine = { lineNumber: 1, kind: "add", text: "const x = 1;" };
  const validBug = { id: "b1", bugType: "stub", severity: "minor", lineIndex: 0, tell: "todo" };
  const validHunk = {
    id: "h1",
    laneIndex: 0,
    ticketId: "t1",
    templateId: "tpl1",
    filePath: "src/app.ts",
    lines: [validLine],
    status: "pending",
    streamProgress: 1,
    bug: validBug,
    reviewedByPlayer: false,
    createdAtSec: 1,
    reviewPenaltySec: 0.5,
    diffStatOverride: { added: 4, removed: 2 },
  };

  it("rejects every invalid field on CodeLine, HunkBug, EditorHunk, and QueuedReviewItem", () => {
    expectEachFieldRejected(
      validLine,
      { lineNumber: "x", kind: "bogus", text: 9, fixedText: 9, fixedKind: "bogus" },
      (r) => validateCodeLine(r, "line"),
    );
    expectEachFieldRejected(
      validBug,
      { id: 1, bugType: "bogus", severity: "bogus", lineIndex: "x", tell: 1 },
      (r) => validateHunkBug(r, "bug"),
    );
    expectEachFieldRejected(
      validHunk,
      {
        id: 1,
        laneIndex: "x",
        ticketId: 1,
        templateId: 1,
        filePath: 1,
        lines: "x",
        status: "bogus",
        streamProgress: "x",
        bug: "x",
        reviewedByPlayer: "x",
        createdAtSec: "x",
        reviewPenaltySec: "x",
        diffStatOverride: "x",
        reviewedLines: "x",
        reviewPaid: "x",
      },
      (r) => validateEditorHunk(r, "hunk"),
    );
    for (const badStat of [
      { added: "x", removed: 1 },
      { added: 1, removed: "x" },
    ]) {
      expect(validateEditorHunk({ ...validHunk, diffStatOverride: badStat }, "hunk").ok).toBe(
        false,
      );
    }
    expectEachFieldRejected(
      {
        id: "q1",
        hunkId: "h1",
        commitHash: "abc",
        prId: null,
        ticketId: "t1",
        lines: [validLine],
        bug: null,
        queuedAtSec: 1,
      },
      {
        id: 1,
        hunkId: 1,
        commitHash: 1,
        prId: 9,
        ticketId: 1,
        lines: "x",
        bug: "x",
        queuedAtSec: "x",
      },
      (r) => validateQueuedReviewItem(r, "queue"),
    );
  });

  it("rejects every invalid field on PullRequest, GitCommit, LatentBug, and RolledBackTicket", () => {
    const validPr = {
      id: "pr1",
      ticketId: "t1",
      commitHashes: ["a"],
      stage: "ci",
      stageRemainingSec: 1,
      stageDurationSec: 5,
      status: "active",
      ciChecksPassed: 1,
      ciChecksTotal: 2,
      bugs: [],
      reviewer: "priya",
      bounce: { bugType: "stub", caughtBy: "ci", isFlaky: false },
    };
    expectEachFieldRejected(
      validPr,
      {
        id: 1,
        ticketId: 1,
        commitHashes: "x",
        stage: "bogus",
        stageRemainingSec: "x",
        stageDurationSec: "x",
        status: "bogus",
        ciChecksPassed: "x",
        ciChecksTotal: "x",
        bugs: "x",
        reviewer: "bogus",
        bounce: "x",
      },
      (r) => validatePullRequest(r, "pr"),
    );
    for (const badBounce of [
      { bugType: "bogus", caughtBy: "ci", isFlaky: false },
      { bugType: "stub", caughtBy: "bogus", isFlaky: false },
      { bugType: null, caughtBy: "ci", isFlaky: "yes" },
    ]) {
      expect(validatePullRequest({ ...validPr, bounce: badBounce }, "pr").ok).toBe(false);
    }
    expect(validatePullRequest({ ...validPr, bugs: null }, "pr").ok).toBe(false);
    expect(validatePullRequest({ ...validPr, reviewer: null }, "pr").ok).toBe(false);
    expectEachFieldRejected(
      { hash: "a1", message: "msg", ticketId: "t1", createdAtSec: 1, reviewed: true },
      { hash: 1, message: 1, ticketId: 1, createdAtSec: "x", reviewed: "x" },
      (r) => validateGitCommit(r, "commit"),
    );
    expectEachFieldRejected(
      { id: "lb1", bugType: "stub", severity: "minor", ticketId: "t1", introducedAtSec: 1 },
      { id: 1, bugType: "bogus", severity: "bogus", ticketId: 1, introducedAtSec: "x" },
      (r) => validateLatentBug(r, "latent"),
    );
    expectEachFieldRejected({ ticketId: "t1", untilSec: 10 }, { ticketId: 1, untilSec: "x" }, (r) =>
      validateRolledBackTicket(r, "rb"),
    );
  });

  it("rejects every invalid field on Incident, GoldenPrompt, PendingWarning, and JobHopOffer", () => {
    const validLog = { index: 0, text: "err", isRootCause: true, tapped: false };
    const validIncident = {
      kind: "incident",
      id: "i1",
      bugId: "b1",
      ticketId: "t1",
      bugType: "stub",
      severity: "minor",
      errorCode: "E500",
      startedAtSec: 1,
      elapsedSec: 1,
      logLines: [validLog],
      matchedCount: 0,
      requiredMatches: 3,
      phase: "triage",
    };
    expectEachFieldRejected(
      validIncident,
      {
        kind: "bogus",
        id: 1,
        bugId: 1,
        ticketId: 1,
        bugType: "bogus",
        severity: "bogus",
        errorCode: 1,
        startedAtSec: "x",
        elapsedSec: "x",
        logLines: ["x"],
        matchedCount: "x",
        requiredMatches: "x",
        phase: "bogus",
      },
      (r) => validateActiveEvent(r, "evt"),
    );
    for (const badLog of [
      { ...validLog, index: "x" },
      { ...validLog, text: 1 },
      { ...validLog, isRootCause: "x" },
      { ...validLog, tapped: "x" },
    ]) {
      expect(validateActiveEvent({ ...validIncident, logLines: [badLog] }, "evt").ok).toBe(false);
    }
    expectEachFieldRejected(
      {
        kind: "golden_prompt",
        id: "g1",
        phase: "drifting",
        remainingSec: 5,
        durationSec: 10,
        speedMultiplier: 5,
      },
      { id: 1, phase: "bogus", remainingSec: "x", durationSec: "x", speedMultiplier: "x" },
      (r) => validateActiveEvent(r, "evt"),
    );
    expectEachFieldRejected(
      {
        kind: "incident",
        message: "warn",
        remainingSec: 3,
        incidentBugId: "b1",
        incidentScripted: false,
      },
      { kind: "bogus", message: 1, remainingSec: "x", incidentBugId: 1, incidentScripted: "no" },
      (r) => validatePendingWarning(r, "warn"),
    );
    expectEachFieldRejected(
      { fromAct: 2, toAct: 3, perkChoices: ["p1"], offeredAtSec: 1 },
      { fromAct: 9, toAct: 9, perkChoices: "x", offeredAtSec: "x" },
      (r) => validateJobHopOffer(r, "hop"),
    );
  });

  it("handles omitted optional sub-fields cleanly and rejects corrupt Phase 1B fields", () => {
    const base = createInitialState(7);
    const result = validateGameState({
      rng: { seed: 7 },
      editor: {},
      pipeline: {},
      prod: {},
      events: {},
      upgrades: {},
      squawk: {},
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual(base);

    expect(validateGameState({ rng: { seed: 7 }, editor: { pendingPrBugs: ["bad"] } }).ok).toBe(
      false,
    );
    expect(
      validateGameState({ rng: { seed: 7 }, editor: { pendingPrCommitHashes: [123] } }).ok,
    ).toBe(false);
    expect(validateGameState({ rng: { seed: 7 }, prod: { coverageDebt: "bad" } }).ok).toBe(false);
  });
});
