import { ok } from "../assert";
import type { Result } from "../assert";
import type { EditorState } from "../state";
import { hunkCount } from "../units";
import { readClampedInt, readStrArray, validateArray } from "./guard-utils";
import type { SaveParseError } from "./guard-utils";
import { validateActivePrBlock, validateEditorHunk, validateHunkBug } from "./validate-entities";

type PendingPrSlice = Pick<
  EditorState,
  "pendingPrBugs" | "pendingPrCommitHashes" | "pendingPrBlocks"
>;

function validatePendingPrSlice(
  raw: Record<string, unknown>,
  defaults: EditorState,
): Result<PendingPrSlice, SaveParseError> {
  const pendingPrBugs =
    raw["pendingPrBugs"] === undefined
      ? ok(defaults.pendingPrBugs)
      : validateArray(raw["pendingPrBugs"], "editor.pendingPrBugs", validateHunkBug);
  if (!pendingPrBugs.ok) return pendingPrBugs;
  const pendingPrCommitHashes = readStrArray(
    raw,
    "pendingPrCommitHashes",
    defaults.pendingPrCommitHashes,
    "editor.pendingPrCommitHashes",
  );
  if (!pendingPrCommitHashes.ok) return pendingPrCommitHashes;
  const pendingPrBlocks =
    raw["pendingPrBlocks"] === undefined
      ? ok(defaults.pendingPrBlocks)
      : validateArray(raw["pendingPrBlocks"], "editor.pendingPrBlocks", validateActivePrBlock);
  if (!pendingPrBlocks.ok) return pendingPrBlocks;
  return ok({
    pendingPrBugs: pendingPrBugs.value,
    pendingPrCommitHashes: pendingPrCommitHashes.value,
    pendingPrBlocks: pendingPrBlocks.value,
  });
}

/** Validates EditorState with backward-compatible defaults for comboCount. */
export function validateEditor(
  raw: Record<string, unknown> | undefined,
  defaults: EditorState,
): Result<EditorState, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  const hunks =
    raw["hunks"] === undefined
      ? ok(defaults.hunks)
      : validateArray(raw["hunks"], "editor.hunks", validateEditorHunk);
  if (!hunks.ok) return hunks;
  const accepted = readClampedInt(
    raw,
    "hunksAcceptedSinceLastCommit",
    defaults.hunksAcceptedSinceLastCommit,
    "editor.hunksAcceptedSinceLastCommit",
    0,
  );
  if (!accepted.ok) return accepted;
  const commits = readClampedInt(
    raw,
    "commitsSinceLastPr",
    defaults.commitsSinceLastPr,
    "editor.commitsSinceLastPr",
    0,
  );
  if (!commits.ok) return commits;
  const comboCount = readClampedInt(raw, "comboCount", defaults.comboCount, "editor.comboCount", 0);
  if (!comboCount.ok) return comboCount;
  const pending = validatePendingPrSlice(raw, defaults);
  if (!pending.ok) return pending;
  return ok({
    hunks: hunks.value,
    hunksAcceptedSinceLastCommit: hunkCount(accepted.value),
    commitsSinceLastPr: commits.value,
    comboCount: comboCount.value,
    ...pending.value,
  });
}
