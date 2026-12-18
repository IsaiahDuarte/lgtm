/** Shared GameState fixtures for the Clicker Dock model tests (never imported by the app). */
import type { EditorHunk, HunkStatus } from "../core/domain-types";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { ratio, seconds } from "../core/units";

export const DOCK_BASE = createInitialState(1);

/** An active Golden Prompt (Review is free, core holds boss starts until it ends). */
export const GOLDEN: GameState["events"]["activeEvent"] = {
  kind: "golden_prompt",
  id: "g",
  phase: "active",
  remainingSec: seconds(5),
  durationSec: seconds(10),
  speedMultiplier: 5,
};

/** A one-line hunk `h-<status>` on the active ticket. */
export function hunk(status: HunkStatus, progress = 1): EditorHunk {
  return {
    id: `h-${status}`,
    laneIndex: 0,
    ticketId: DOCK_BASE.sprint.activeTicketId ?? "t",
    templateId: "x",
    filePath: "src/a.ts",
    lines: [{ kind: "add", text: "x", lineNumber: 1 }],
    status,
    streamProgress: ratio(progress),
    bug: null,
    reviewedByPlayer: false,
    createdAtSec: seconds(0),
  };
}

/** A paid, mid-review hunk with `checked` of `total` lines already stepped through. */
export function reviewingHunk(checked: number, total: number): EditorHunk {
  const lines = Array.from({ length: total }, (_, index) => ({
    kind: "add" as const,
    text: `line ${String(index)}`,
    lineNumber: index + 1,
  }));
  return { ...hunk("reviewing"), lines, reviewedLines: checked, reviewPaid: true };
}

export function withHunks(state: GameState, hunks: readonly EditorHunk[]): GameState {
  return { ...state, editor: { ...state.editor, hunks } };
}
