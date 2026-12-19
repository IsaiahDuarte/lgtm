import { describe, expect, it } from "vitest";
import type { EditorHunk, PullRequest } from "../core/domain-types";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { arr, dollars, ratio, seconds, tokens, users, xp } from "../core/units";
import {
  FIRST_RUN_HINTS,
  GUIDED_STEP_IDS,
  GUIDE_STEP_TOTAL,
  HINT_MAX_WORDS,
  hintCommandsForEvents,
  selectFirstRunHint,
  skipGuideCommands,
} from "./first-run-hints-model";

const base = createInitialState(19);

function withPending(reviewedByPlayer = false): GameState {
  const hunk: EditorHunk = {
    id: "h1",
    laneIndex: 0,
    ticketId: "t",
    templateId: "x",
    filePath: "src/a.ts",
    lines: [{ kind: "add", text: "x", lineNumber: 1 }],
    status: "pending",
    streamProgress: ratio(1),
    bug: null,
    reviewedByPlayer,
    createdAtSec: seconds(0),
  };
  return { ...base, editor: { ...base.editor, hunks: [hunk] } };
}

function makePr(): PullRequest {
  return {
    id: "pr-1",
    ticketId: base.sprint.activeTicketId ?? "t-01-blue-button",
    commitHashes: ["abc1234"],
    stage: "merge",
    stageRemainingSec: seconds(0),
    stageDurationSec: seconds(1),
    status: "waiting_manual",
    ciChecksPassed: 0,
    ciChecksTotal: 0,
    bugs: [],
    reviewer: "priya",
    bounce: null,
  };
}

function tutorial(patch: Partial<GameState["tutorial"]>): GameState {
  return { ...base, tutorial: { ...base.tutorial, ...patch } };
}

describe("guided tutorial & first-run hints", () => {
  it("defines 6 numbered walkthrough steps plus 1 Flow tip within the scannable word budget", () => {
    expect(GUIDED_STEP_IDS).toHaveLength(GUIDE_STEP_TOTAL);
    expect(FIRST_RUN_HINTS).toHaveLength(GUIDE_STEP_TOTAL + 1);
    for (const hint of FIRST_RUN_HINTS) {
      expect(hint.kicker.length).toBeGreaterThan(0);
      expect(hint.title.length).toBeGreaterThan(0);
      expect(hint.caption.split(/\s+/).filter((w) => /\w/.test(w)).length).toBeLessThanOrEqual(
        HINT_MAX_WORDS,
      );
      expect(hint.autoDismissMs).toBeNull();
    }
  });

  it("walks through Step 1 (Prompt) -> Step 2 (LGTM vs Review) on the opening hunk", () => {
    const first = selectFirstRunHint(base);
    expect(first?.id).toBe("first-prompt");
    expect(first?.step).toEqual({ current: 1, total: GUIDE_STEP_TOTAL });
    expect(first?.caption).not.toContain("(Space)");
    expect(selectFirstRunHint(base, true)?.caption).toContain("(Space)");

    const pending = withPending();
    const second = selectFirstRunHint(pending);
    expect(second?.id).toBe("first-verdict");
    expect(second?.target).toBe("verdict");
    expect(second?.step).toEqual({ current: 2, total: GUIDE_STEP_TOTAL });
    expect(second?.caption).not.toContain("(R)");
    expect(selectFirstRunHint(pending, true)?.caption).toContain("(R)");
  });

  it("never shows intro hints once completed, and shows nothing for Act 2+ veterans", () => {
    const done = tutorial({ introCompleted: true });
    expect(selectFirstRunHint(done)).toBeNull();
    const veteran: GameState = { ...base, clock: { ...base.clock, act: 2 } };
    expect(selectFirstRunHint(veteran)).toBeNull();
    expect(
      hintCommandsForEvents(veteran, [{ type: "PrOpened", prId: "p", ticketId: "t" }]),
    ).toEqual([]);
  });

  it("dismisses Step 1 on stream and completes the opening intro on the first verdict", () => {
    const streamed = hintCommandsForEvents(base, [
      { type: "HunkStreamed", hunkId: "h", ticketId: "t", lineCount: 3 },
    ]);
    expect(streamed).toEqual([{ type: "DismissTutorialStep", stepId: "first-prompt" }]);
    const verdict = hintCommandsForEvents(base, [{ type: "ReviewStarted", hunkId: "h" }]);
    expect(verdict).toContainEqual({ type: "CompleteTutorialIntro" });
    expect(verdict).toContainEqual({ type: "DismissTutorialStep", stepId: "first-verdict" });
  });

  it("hides a dismissed step and skips the whole 6-step guide cleanly", () => {
    const dismissed = tutorial({ dismissedStepIds: ["first-prompt"] });
    expect(selectFirstRunHint(dismissed)).toBeNull();
    expect(selectFirstRunHint(withPending(true))).toBeNull();

    const skip = skipGuideCommands(base);
    expect(skip).toContainEqual({ type: "CompleteTutorialIntro" });
    for (const stepId of GUIDED_STEP_IDS) {
      expect(skip).toContainEqual({ type: "DismissTutorialStep", stepId });
    }
  });

  it("guides Step 3 (Line Review) while mid-review or on the next affordable change", () => {
    const pending = withPending(true);
    const hunk = pending.editor.hunks[0];
    if (!hunk) throw new Error("fixture");
    const reviewing: GameState = {
      ...pending,
      tutorial: { ...pending.tutorial, introCompleted: true },
      editor: { ...pending.editor, hunks: [{ ...hunk, status: "reviewing" }] },
    };
    const hint = selectFirstRunHint(reviewing);
    expect(hint?.id).toBe("first-review");
    expect(hint?.step).toEqual({ current: 3, total: GUIDE_STEP_TOTAL });
    expect(hint?.target).toBe("review");

    const after: GameState = {
      ...withPending(),
      tutorial: { ...base.tutorial, introCompleted: true },
    };
    expect(selectFirstRunHint(after)?.id).toBe("first-review");
    const broke: GameState = { ...after, currencies: { ...after.currencies, tokens: tokens(0) } };
    expect(selectFirstRunHint(broke)?.id).not.toBe("first-review");
    const step = hintCommandsForEvents(after, [
      { type: "ReviewLineChecked", hunkId: "h1", reviewedLines: 1, totalLines: 3 },
    ]);
    expect(step).toContainEqual({ type: "DismissTutorialStep", stepId: "first-review" });
  });

  it("guides Step 4 (Open PR), Step 5 (Merge PR #1), Step 6 (Upgrade), and the Flow tip", () => {
    const after = tutorial({ introCompleted: true });
    const ready: GameState = {
      ...after,
      editor: {
        ...after.editor,
        hunksAcceptedSinceLastCommit: after.sprint.hunksRequiredForTicket,
      },
    };
    expect(selectFirstRunHint(ready)?.id).toBe("first-pr-ready");
    expect(selectFirstRunHint(ready)?.step?.current).toBe(4);

    const inFlight: GameState = {
      ...after,
      pipeline: { ...after.pipeline, pullRequests: [makePr()] },
    };
    expect(selectFirstRunHint(inFlight)?.id).toBe("first-merge");
    expect(selectFirstRunHint(inFlight)?.step?.current).toBe(5);
    expect(
      hintCommandsForEvents(inFlight, [
        {
          type: "TicketShipped",
          prId: "pr-1",
          ticketId: "t",
          usersGained: users(2),
          arrGained: arr(2400),
          escapedBugCount: 0,
        },
      ]),
    ).toEqual([{ type: "DismissTutorialStep", stepId: "first-merge" }]);

    const rich: GameState = {
      ...after,
      currencies: { ...after.currencies, dollars: dollars(1_000_000) },
    };
    expect(selectFirstRunHint(rich)?.id).toBe("first-upgrade");
    expect(selectFirstRunHint(rich)?.step?.current).toBe(6);

    const flow: GameState = {
      ...after,
      flow: { ...after.flow, meter: ratio(1), activeRemainingSec: seconds(0) },
    };
    expect(selectFirstRunHint(flow)?.id).toBe("first-flow");
    expect(selectFirstRunHint(flow)?.step).toBeNull();
    expect(
      hintCommandsForEvents(after, [
        { type: "ReviewCompletedClean", hunkId: "h", xpEarned: xp(4) },
      ]),
    ).toContainEqual({ type: "DismissTutorialStep", stepId: "first-review" });
  });
});
