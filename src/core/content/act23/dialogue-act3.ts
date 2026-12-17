import { ACT3_EVENT_SQUAWK_LINES } from "./dialogue-act3-events";
import { ACT3_STORY_SQUAWK_LINES } from "./dialogue-act3-story";
import type { Act23SquawkLineDef } from "./schemas-act23";

/** Complete Act 3 Squawk dialogue combining story beats and loop/chaos events. */
export const ACT3_SQUAWK_LINES = [
  ...ACT3_STORY_SQUAWK_LINES,
  ...ACT3_EVENT_SQUAWK_LINES,
] as const satisfies readonly Act23SquawkLineDef[];
