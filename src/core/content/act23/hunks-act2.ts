import type { HunkTemplateDef } from "../schemas";
import { ACT2_AI_HUNKS } from "./hunks-act2-ai";
import { ACT2_API_HUNKS } from "./hunks-act2-api";
import { ACT2_CONFIG_HUNKS } from "./hunks-act2-config";
import { ACT2_DATA_HUNKS } from "./hunks-act2-data";
import { ACT2_OPS_HUNKS } from "./hunks-act2-ops";
import { ACT2_SECURITY_HUNKS } from "./hunks-act2-security";
import { ACT2_TEST_HUNKS } from "./hunks-act2-tests";
import { ACT2_UI_HUNKS } from "./hunks-act2-ui";

/**
 * Complete Act 2 realistic-TypeScript hunk template library: Mid @ Bluefin, where the claims portal
 * goes "AI-powered", on-call starts, and The Audit arrives (spec-v1.md §2, §6).
 */
export const ACT2_HUNK_TEMPLATES = [
  ...ACT2_UI_HUNKS,
  ...ACT2_AI_HUNKS,
  ...ACT2_API_HUNKS,
  ...ACT2_DATA_HUNKS,
  ...ACT2_OPS_HUNKS,
  ...ACT2_SECURITY_HUNKS,
  ...ACT2_TEST_HUNKS,
  ...ACT2_CONFIG_HUNKS,
] as const satisfies readonly HunkTemplateDef[];
