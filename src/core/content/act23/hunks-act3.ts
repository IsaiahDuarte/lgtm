import type { HunkTemplateDef } from "../schemas";
import { ACT3_API_HUNKS } from "./hunks-act3-api";
import { ACT3_CLIENT_HUNKS } from "./hunks-act3-client";
import { ACT3_CONFIG_HUNKS } from "./hunks-act3-config";
import { ACT3_DATA_HUNKS } from "./hunks-act3-data";
import { ACT3_REALTIME_HUNKS } from "./hunks-act3-realtime";
import { ACT3_SWARM_HUNKS } from "./hunks-act3-swarm";
import { ACT3_TEST_HUNKS } from "./hunks-act3-tests";
import { ACT3_UI_HUNKS } from "./hunks-act3-ui";

/**
 * Complete Act 3 realistic-TypeScript hunk template library: Senior @ Sprout, a consumer plant-care
 * app with live users, push reminders, Teraflop Megacluster lanes, and Launch Day (spec-v1.md §2, §6).
 */
export const ACT3_HUNK_TEMPLATES = [
  ...ACT3_UI_HUNKS,
  ...ACT3_CLIENT_HUNKS,
  ...ACT3_API_HUNKS,
  ...ACT3_REALTIME_HUNKS,
  ...ACT3_DATA_HUNKS,
  ...ACT3_SWARM_HUNKS,
  ...ACT3_TEST_HUNKS,
  ...ACT3_CONFIG_HUNKS,
] as const satisfies readonly HunkTemplateDef[];
