import { ACT2_SQUAWK_LINES } from "./dialogue-act2";
import { ACT3_SQUAWK_LINES } from "./dialogue-act3";
import { ENDINGS_SQUAWK_LINES } from "./dialogue-endings";
import type { Act23SquawkLineDef } from "./schemas-act23";

/**
 * Complete Acts 2-3, Act bosses, endings, and offline catch-up Squawk script (spec-v1.md §6a).
 * State-triggered, concise, grawlix-masked by default with `uncensoredText` only when `*` appears.
 */
export const ACT23_SQUAWK_LINES = [
  ...ACT2_SQUAWK_LINES,
  ...ACT3_SQUAWK_LINES,
  ...ENDINGS_SQUAWK_LINES,
] as const satisfies readonly Act23SquawkLineDef[];

/** Derived literal union of all Act 2-3 Squawk dialogue line identifiers. */
export type Act23SquawkLineId = (typeof ACT23_SQUAWK_LINES)[number]["id"];

const ACT23_SQUAWK_MAP: ReadonlyMap<string, Act23SquawkLineDef> = new Map(
  ACT23_SQUAWK_LINES.map((line) => [line.id, line]),
);

/** Returns the Act 2-3 Squawk line definition for a given line ID, or undefined if unknown. */
export function getAct23SquawkLine(lineId: string): Act23SquawkLineDef | undefined {
  return ACT23_SQUAWK_MAP.get(lineId);
}
