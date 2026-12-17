import { ACT2_EVENT_SQUAWK_LINES } from "./dialogue-act2-events";
import { ACT2_STORY_SQUAWK_LINES } from "./dialogue-act2-story";
import type { Act23SquawkLineDef } from "./schemas-act23";

/** Complete Act 2 Squawk dialogue combining story beats and loop/chaos events. */
export const ACT2_SQUAWK_LINES = [
  ...ACT2_STORY_SQUAWK_LINES,
  ...ACT2_EVENT_SQUAWK_LINES,
] as const satisfies readonly Act23SquawkLineDef[];
