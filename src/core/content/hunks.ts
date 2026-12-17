import { ACT1_API_HUNKS } from "./hunks-api";
import { ACT1_CONFIG_HUNKS } from "./hunks-config";
import { ACT1_DATA_HUNKS } from "./hunks-data";
import { ACT1_TEST_HUNKS } from "./hunks-tests";
import { ACT1_UI_HUNKS } from "./hunks-ui";
import type { HunkTemplateDef } from "./schemas";

/**
 * Complete Act 1 realistic-TypeScript hunk template library (spec-v1.md §2).
 * Each bug variant swaps exactly one clean line for its buggy twin; the clean line is the fix.
 */
export const ACT1_HUNK_TEMPLATES = [
  ...ACT1_UI_HUNKS,
  ...ACT1_API_HUNKS,
  ...ACT1_DATA_HUNKS,
  ...ACT1_TEST_HUNKS,
  ...ACT1_CONFIG_HUNKS,
] as const satisfies readonly HunkTemplateDef[];
