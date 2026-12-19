import { ACT1_BANTER_LINES } from "./dialogue-banter";
import { ACT1_BANTER_EXTRA_LINES } from "./dialogue-banter-extra";
import { ACT1_BANTER_MORE_LINES } from "./dialogue-banter-more";
import { CHALLENGE_SQUAWK_LINES } from "./dialogue-challenges";
import { ACT1_DM_DECISION_LINES } from "./dialogue-dm-decisions";
import { ACT1_EVENT_LINES } from "./dialogue-events";
import { ACT1_INCIDENT_LINES } from "./dialogue-incidents";
import { ACT1_STORY_LINES } from "./dialogue-story";
import type { SquawkLineDef } from "./schemas";

/**
 * Complete Act 1 Squawk script (spec-v1.md §6a): state-triggered, mostly <= 12 words,
 * grawlix-masked by default with an `uncensoredText` twin only when `maskedText` contains `*`.
 */
export const ACT1_SQUAWK_LINES = [
  ...ACT1_STORY_LINES,
  ...ACT1_INCIDENT_LINES,
  ...ACT1_EVENT_LINES,
  ...ACT1_BANTER_LINES,
  ...ACT1_BANTER_EXTRA_LINES,
  ...ACT1_BANTER_MORE_LINES,
  ...ACT1_DM_DECISION_LINES,
  ...CHALLENGE_SQUAWK_LINES,
] as const satisfies readonly SquawkLineDef[];
