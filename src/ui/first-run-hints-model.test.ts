import { describe, expect, it } from "vitest";
import { createInitialState } from "../core/state";
import type { EditorHunk } from "../core/domain-types";
import type { GameState } from "../core/state";
import { dollars, ratio, seconds, xp } from "../core/units";
import {
  CONTEXT_HINT_MS,
  FIRST_RUN_HINTS,
  HINT_MAX_WORDS,
  hintCommandsForEvents,
  selectFirstRunHint,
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

function tutorial(patch: Partial<GameState["tutorial"]>): GameState {
  return { ...base, tutorial: { ...base.tutorial, ...patch } };
}

describe("first-run hints", () => {
  it("keeps every caption at or under the word budget", () => {
    expect(FIRST_RUN_HINTS).toHaveLength(6);
    for (const hint of FIRST_RUN_HINTS) {
      expect(hint.caption.split(/\s+/).filter((w) => /\w/.test(w)).length).toBeLessThanOrEqual(
        HINT_MAX_WORDS,
      );
    }
  });

  it("shows the Prompt hint first, then the verdict hint on the first pending hunk", () => {
    expect(selectFirstRunHint(base)?.id).toBe("first-prompt");
    const pending = withPending();
    expect(selectFirstRunHint(pending)?.id).toBe("first-verdict");
    expect(selectFirstRunHint(pending)?.target).toBe("verdict");
  });

  it("never shows intro hints once the intro is completed, and nothing for Act 2+ veterans", () => {
    const done = tutorial({ introCompleted: true });
    expect(selectFirstRunHint(done)).toBeNull();
    const veteran: GameState = { ...base, clock: { ...base.clock, act: 2 } };
    expect(selectFirstRunHint(veteran)).toBeNull();
    expect(
      hintCommandsForEvents(veteran, [{ type: "PrOpened", prId: "p", ticketId: "t" }]),
    ).toEqual([]);
  });

  it("dismisses the Prompt hint on stream and completes the intro on the first verdict", () => {
    const streamed = hintCommandsForEvents(base, [
      { type: "HunkStreamed", hunkId: "h", ticketId: "t", lineCount: 3 },
    ]);
    expect(streamed).toEqual([{ type: "DismissTutorialStep", stepId: "first-prompt" }]);
    const verdict = hintCommandsForEvents(base, [{ type: "ReviewStarted", hunkId: "h" }]);
    expect(verdict).toContainEqual({ type: "CompleteTutorialIntro" });
    expect(verdict).toContainEqual({ type: "DismissTutorialStep", stepId: "first-verdict" });
  });

  it("hides a dismissed hint", () => {
    const dismissed = tutorial({ dismissedStepIds: ["first-prompt"] });
    expect(selectFirstRunHint(dismissed)).toBeNull();
    expect(selectFirstRunHint(withPending(true))).toBeNull();
  });

  it("teaches reviewing the first time a change is under review (after the intro)", () => {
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
    expect(hint?.autoDismissMs).toBe(CONTEXT_HINT_MS);
    const seen = {
      ...reviewing,
      tutorial: { ...reviewing.tutorial, dismissedStepIds: ["first-review"] },
    };
    expect(selectFirstRunHint(seen)).toBeNull();
  });

  it("nudges the full coffee mug and an affordable upgrade in Act 1", () => {
    const after = tutorial({ introCompleted: true });
    const flow: GameState = {
      ...after,
      flow: { ...after.flow, meter: ratio(1), activeRemainingSec: seconds(0) },
    };
    expect(selectFirstRunHint(flow)?.id).toBe("first-flow");
    expect(selectFirstRunHint(flow)?.target).toBe("flow");
    const rich: GameState = {
      ...after,
      currencies: { ...after.currencies, dollars: dollars(1_000_000) },
    };
    expect(selectFirstRunHint(rich)?.id).toBe("first-upgrade");
  });

  it("points at Open PR once every change of the first ticket is approved", () => {
    const after = tutorial({ introCompleted: true });
    const ready: GameState = {
      ...after,
      editor: {
        ...after.editor,
        hunksAcceptedSinceLastCommit: after.sprint.hunksRequiredForTicket,
      },
    };
    expect(selectFirstRunHint(ready)?.id).toBe("first-pr-ready");
    const shipped: GameState = { ...ready, stats: { ...ready.stats, careerTicketsShipped: 1 } };
    expect(selectFirstRunHint(shipped)?.id).not.toBe("first-pr-ready");
  });

  it("retires each contextual hint the first time its action happens", () => {
    const after = tutorial({ introCompleted: true });
    expect(hintCommandsForEvents(after, [{ type: "PrOpened", prId: "p", ticketId: "t" }])).toEqual([
      { type: "DismissTutorialStep", stepId: "first-pr-ready" },
    ]);
    expect(
      hintCommandsForEvents(after, [{ type: "FlowStateActivated", durationSec: seconds(12) }]),
    ).toEqual([{ type: "DismissTutorialStep", stepId: "first-flow" }]);
    const clean = hintCommandsForEvents(after, [
      { type: "ReviewCompletedClean", hunkId: "h", xpEarned: xp(1) },
    ]);
    expect(clean).toContainEqual({ type: "DismissTutorialStep", stepId: "first-review" });
    expect(clean).not.toContainEqual({ type: "CompleteTutorialIntro" });
  });
});
