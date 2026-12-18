import { describe, expect, it } from "vitest";
import type { EditorHunk } from "../core/domain-types";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { ratio, seconds } from "../core/units";
import { lineReviewState } from "./editor-active-hunk";
import type { EditorRow } from "./editor-model";
import { buildEditorRows } from "./editor-model";

const base = createInitialState(1);

function hunk(patch: Partial<EditorHunk>): EditorHunk {
  return {
    id: "h1",
    laneIndex: 0,
    ticketId: base.sprint.activeTicketId ?? "t",
    templateId: "x",
    filePath: "src/a.ts",
    lines: [0, 1, 2, 3].map((index) => ({
      kind: "add" as const,
      text: `const v${String(index)} = ${String(index)};`,
      lineNumber: index + 1,
    })),
    status: "pending",
    streamProgress: ratio(1),
    bug: null,
    reviewedByPlayer: false,
    createdAtSec: seconds(0),
    ...patch,
  };
}

function activeRow(patch: Partial<EditorHunk>): Extract<EditorRow, { kind: "active" }> {
  const state: GameState = { ...base, editor: { ...base.editor, hunks: [hunk(patch)] } };
  const row = buildEditorRows(state, {}).find((item) => item.kind === "active");
  if (row?.kind !== "active") throw new Error("fixture: no active row");
  return row;
}

function states(patch: Partial<EditorHunk>): readonly string[] {
  const row = activeRow(patch);
  return row.hunk.lines.map((_, index) => lineReviewState(row, index));
}

describe("lineReviewState: the review cursor walks the diff line by line", () => {
  it("leaves an unreviewed pending hunk unchecked (no cursor before the first Review tap)", () => {
    expect(states({})).toEqual(["unchecked", "unchecked", "unchecked", "unchecked"]);
  });

  it("checks lines above the cursor and puts the cursor on the next unchecked line", () => {
    expect(states({ status: "reviewing", reviewedLines: 1, reviewPaid: true })).toEqual([
      "checked",
      "scanning",
      "unchecked",
      "unchecked",
    ]);
    expect(states({ status: "reviewing", reviewedLines: 3, reviewPaid: true })).toEqual([
      "checked",
      "checked",
      "checked",
      "scanning",
    ]);
  });

  it("marks an auto-scanned hunk fully checked so only LGTM is left", () => {
    expect(states({ reviewedByPlayer: true })).toEqual([
      "checked",
      "checked",
      "checked",
      "checked",
    ]);
  });

  it("keeps the row signature stable across review steps (guarded updates, no rebuild)", () => {
    const first = activeRow({ status: "reviewing", reviewedLines: 1 });
    const next = activeRow({ status: "reviewing", reviewedLines: 2 });
    expect(next.signature).toBe(first.signature);
  });
});
