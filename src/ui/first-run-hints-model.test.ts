import { describe, expect, it } from "vitest";
import { createInitialState } from "../core/state";
import type { EditorHunk } from "../core/domain-types";
import type { GameState } from "../core/state";
import { ratio, seconds } from "../core/units";
import {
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
    expect(FIRST_RUN_HINTS).toHaveLength(2);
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

  it("never shows hints once the intro is completed or for veterans", () => {
    const done = tutorial({ introCompleted: true });
    expect(selectFirstRunHint(done)).toBeNull();
    const veteran: GameState = { ...base, stats: { ...base.stats, ticketsShipped: 1 } };
    expect(selectFirstRunHint(veteran)).toBeNull();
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
});
