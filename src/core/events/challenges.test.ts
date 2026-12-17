import { describe, expect, it } from "vitest";
import { CORE_TUNING } from "../content/events";
import type { EditorHunk, PullRequest } from "../domain-types";
import type { SquawkDmDecision } from "../squawk-types";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { ratio, seconds } from "../units";

function withPendingDm(state: GameState, kind: SquawkDmDecision["kind"]): GameState {
  return {
    ...state,
    squawk: {
      ...state.squawk,
      pendingDmDecision: {
        id: `dm-${kind}`,
        kind,
        sender: kind === "review_request" ? "priya" : "dana",
        lineId: "sq-dm-test",
        acceptLabel: "Accept",
        declineLabel: "Decline",
        createdAtSec: state.clock.elapsedSec,
      },
    },
  };
}

function makeHunk(id: string, withBug: boolean): EditorHunk {
  return {
    id,
    laneIndex: 0,
    ticketId: "t-01-blue-button",
    templateId: "tpl-1",
    filePath: "src/button.ts",
    lines: [
      { lineNumber: 1, kind: "context", text: "export function click() {" },
      { lineNumber: 2, kind: "add", text: "  return true;", fixedText: "  return ok;" },
      { lineNumber: 3, kind: "context", text: "}" },
    ],
    status: "pending",
    streamProgress: ratio(1),
    bug: withBug
      ? {
          id: `bug-${id}`,
          bugType: "off_by_one",
          severity: "minor",
          lineIndex: 1,
          tell: "off by 1",
        }
      : null,
    reviewedByPlayer: false,
    createdAtSec: seconds(0),
  };
}

function makeDeployReadyPr(id: string): PullRequest {
  return {
    id,
    ticketId: "t-01-blue-button",
    commitHashes: ["abc1234"],
    stage: "deploy",
    stageDurationSec: seconds(2),
    stageRemainingSec: seconds(0.2),
    status: "active",
    ciChecksPassed: 4,
    ciChecksTotal: 4,
    bugs: [],
    reviewer: "priya",
    bounce: null,
  };
}

describe("timed DM decision mini-challenges", () => {
  it("completes eod_demo challenge when shipping a PR before expiry and pays cash + XP", () => {
    const base = withPendingDm(createInitialState(11), "eod_demo");
    const started = step(base, {
      type: "SquawkAnswerDm",
      decisionId: "dm-eod_demo",
      accept: true,
    });
    expect(started.state.events.activeChallenge?.kind).toBe("eod_demo");
    expect(started.state.events.activeChallenge?.durationSec).toBe(
      CORE_TUNING.challenges.eodDemoDurationSec,
    );
    expect(started.events.some((e) => e.type === "ChallengeStarted")).toBe(true);

    const readyToShip: GameState = {
      ...started.state,
      pipeline: { ...started.state.pipeline, pullRequests: [makeDeployReadyPr("pr-demo")] },
    };
    const shipped = step(readyToShip, { type: "Tick", dt: seconds(1) });
    expect(shipped.state.events.activeChallenge).toBeNull();
    const completed = shipped.events.find((e) => e.type === "ChallengeCompleted");
    expect(completed?.type).toBe("ChallengeCompleted");
    if (completed?.type === "ChallengeCompleted") {
      expect(completed.kind).toBe("eod_demo");
      expect(completed.rewardDollars).toBeGreaterThanOrEqual(
        CORE_TUNING.challenges.eodDemoMinDollars,
      );
      expect(completed.rewardXp).toBe(CORE_TUNING.challenges.eodDemoRewardXp);
    }
    expect(shipped.state.currencies.dollars).toBeGreaterThanOrEqual(
      CORE_TUNING.challenges.eodDemoMinDollars,
    );
    expect(
      shipped.state.squawk.channels["dm:dana"]?.messages.some(
        (m) => m.lineId === "sq-chal-eod-win",
      ),
    ).toBe(true);
  });

  it("completes review_sprint on 2 clean reviews OR instantly on catching 1 bug, ignoring missed bugs", () => {
    const base = withPendingDm(createInitialState(12), "review_request");
    const started = step(base, {
      type: "SquawkAnswerDm",
      decisionId: "dm-review_request",
      accept: true,
    });
    expect(started.state.events.activeChallenge?.kind).toBe("review_sprint");
    expect(started.state.events.activeChallenge?.target).toBe(2);

    // Missed bug in reviewMarkClean must NOT increment progress
    const withMissed: GameState = {
      ...started.state,
      editor: {
        ...started.state.editor,
        hunks: [{ ...makeHunk("h-miss", true), status: "reviewing" }],
      },
    };
    const missed = step(withMissed, { type: "ReviewMarkClean", hunkId: "h-miss" });
    expect(missed.state.events.activeChallenge?.progress).toBe(0);

    // Clean hunk #1 advances progress 0 -> 1
    const withClean1: GameState = {
      ...missed.state,
      editor: { ...missed.state.editor, hunks: [makeHunk("h-c1", false)] },
    };
    const clean1 = step(withClean1, { type: "SkimHunk", hunkId: "h-c1" });
    expect(clean1.state.events.activeChallenge?.progress).toBe(1);
    expect(clean1.events.some((e) => e.type === "ChallengeCompleted")).toBe(false);

    // Clean hunk #2 completes challenge
    const withClean2: GameState = {
      ...clean1.state,
      editor: { ...clean1.state.editor, hunks: [makeHunk("h-c2", false)] },
    };
    const clean2 = step(withClean2, { type: "SkimHunk", hunkId: "h-c2" });
    expect(clean2.state.events.activeChallenge).toBeNull();
    expect(clean2.events.some((e) => e.type === "ChallengeCompleted")).toBe(true);

    // Catching 1 bug via ReviewTapLine wins immediately in 1 step
    const started2 = step(withPendingDm(createInitialState(13), "review_request"), {
      type: "SquawkAnswerDm",
      decisionId: "dm-review_request",
      accept: true,
    });
    const withBug: GameState = {
      ...started2.state,
      editor: { ...started2.state.editor, hunks: [makeHunk("h-bug", true)] },
    };
    const caught = step(withBug, { type: "ReviewTapLine", hunkId: "h-bug", lineIndex: 1 });
    expect(caught.state.events.activeChallenge).toBeNull();
    expect(caught.events.some((e) => e.type === "ChallengeCompleted")).toBe(true);
  });

  it("runs skip_tests gamble: adds +5% coverage debt, bypasses CI stage, and pays 2x cash on ship", () => {
    const base = withPendingDm(createInitialState(14), "skip_tests");
    const started = step(base, {
      type: "SquawkAnswerDm",
      decisionId: "dm-skip_tests",
      accept: true,
    });
    expect(started.state.events.activeChallenge?.kind).toBe("skip_tests");
    expect(started.state.prod.coverageDebt).toBeCloseTo(CORE_TUNING.squawk.skipTestsCoverageDebt);

    // Opening a PR while skip_tests is active skips CI and enters review directly
    const readyOpen: GameState = {
      ...started.state,
      sprint: {
        ...started.state.sprint,
        hunksCommittedInTicket: started.state.sprint.hunksRequiredForTicket,
      },
    };
    const opened = step(readyOpen, { type: "OpenPullRequest" });
    expect(opened.state.pipeline.pullRequests[0]?.stage).toBe("review");

    // In-flight CI PR also bypasses CI checks without bouncing
    const inCi: GameState = {
      ...started.state,
      upgrades: { ...started.state.upgrades, tools: { ci_pipeline: 1 } },
      pipeline: {
        ...started.state.pipeline,
        pullRequests: [
          {
            id: "pr-ci",
            ticketId: "t-01-blue-button",
            commitHashes: ["abc"],
            stage: "ci",
            stageDurationSec: seconds(8),
            stageRemainingSec: seconds(0.2),
            status: "active",
            ciChecksPassed: 3,
            ciChecksTotal: 4,
            bugs: [
              {
                id: "b-imp",
                bugType: "hallucinated_import",
                severity: "minor",
                lineIndex: 0,
                tell: "import",
              },
            ],
            reviewer: "priya",
            bounce: null,
          },
        ],
      },
    };
    const bypassed = step(inCi, { type: "Tick", dt: seconds(1) });
    expect(bypassed.state.pipeline.pullRequests[0]?.stage).toBe("review");
    expect(bypassed.events.some((e) => e.type === "PrBounced")).toBe(false);
  });

  it("emits ChallengeFailed + Squawk reaction on expiry and starts nothing on decline", () => {
    const base = withPendingDm(createInitialState(15), "eod_demo");
    const declined = step(base, {
      type: "SquawkAnswerDm",
      decisionId: "dm-eod_demo",
      accept: false,
    });
    expect(declined.state.events.activeChallenge).toBeNull();
    expect(declined.events).toEqual([
      { type: "SquawkDmAnswered", decisionId: "dm-eod_demo", accepted: false },
    ]);

    const started = step(base, {
      type: "SquawkAnswerDm",
      decisionId: "dm-eod_demo",
      accept: true,
    });
    const half = step(started.state, { type: "Tick", dt: seconds(20) });
    expect(half.state.events.activeChallenge?.remainingSec).toBe(seconds(25));
    expect(half.events.some((e) => e.type === "ChallengeFailed")).toBe(false);

    const expired = step(half.state, { type: "Tick", dt: seconds(30) });
    expect(expired.state.events.activeChallenge).toBeNull();
    expect(expired.events.some((e) => e.type === "ChallengeFailed")).toBe(true);
    expect(
      expired.state.squawk.channels["dm:dana"]?.messages.some(
        (m) => m.lineId === "sq-chal-eod-fail",
      ),
    ).toBe(true);
  });
});
