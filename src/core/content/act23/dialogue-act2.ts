import { ACT2_BANTER_SQUAWK_LINES } from "./dialogue-act2-banter";
import { ACT2_EVENT_SQUAWK_LINES } from "./dialogue-act2-events";
import { ACT2_POOL_SQUAWK_LINES } from "./dialogue-act2-pools";
import { ACT2_STORY_SQUAWK_LINES } from "./dialogue-act2-story";
import type { Act23SquawkLineDef } from "./schemas-act23";

/** Complete Act 2 Squawk dialogue combining story beats, chaos events, and repeatable pools. */
export const ACT2_SQUAWK_LINES = [
  ...ACT2_STORY_SQUAWK_LINES,
  ...ACT2_EVENT_SQUAWK_LINES,
  ...ACT2_POOL_SQUAWK_LINES,
  ...ACT2_BANTER_SQUAWK_LINES,
] as const satisfies readonly Act23SquawkLineDef[];
