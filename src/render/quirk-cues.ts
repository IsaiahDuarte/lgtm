/**
 * Model-quirk and V6 juice cues (spec §1.3, §2.2) as dock pop specs: `10× CRIT +$X`, `+N HUNKS`,
 * `JACKPOT ×5 +$X`, `NECROMANCER +$X`, `+N USERS`, plus the Merge Lord activation stamp.
 * The particle puffs for the same events are routed in `fx-routing.ts`. DOM-free.
 */
import type { DomainEvent } from "../core/events";
import { compactCount, compactDollars } from "./objective-model";

export type DockPopTone = "cash" | "xp" | "token" | "crit" | "jackpot" | "combo" | "break";

export interface DockPopSpec {
  readonly text: string;
  readonly tone: DockPopTone;
}

/** How long a pop of each tone floats (crit and jackpot linger a little longer). */
export const POP_LIFETIME_MS: Readonly<Record<DockPopTone, number>> = {
  cash: 900,
  xp: 900,
  token: 900,
  crit: 1200,
  jackpot: 1200,
  combo: 900,
  break: 900,
};

function plus(dollars: number): string {
  return `+${compactDollars(dollars)}`;
}

/** Pop for one V6 juice / quirk event, or null when the event isn't one of them. */
export function juicePopFor(event: DomainEvent): DockPopSpec | null {
  if (event.type === "HunkCritted") {
    return { text: `10× CRIT ${plus(event.bonusDollars)}`, tone: "crit" };
  }
  if (event.type === "OneShotLanded") {
    return { text: `+${String(Math.round(event.creditGranted))} HUNKS`, tone: "jackpot" };
  }
  if (event.type === "ShipJackpot") {
    const text = `JACKPOT ×${String(event.multiplier)} ${plus(event.bonusDollars)}`;
    return { text, tone: "jackpot" };
  }
  if (event.type === "TestNecromancerBounty") {
    return { text: `NECROMANCER ${plus(event.bonusDollars)}`, tone: "xp" };
  }
  if (event.type === "AgentWandered" && event.outcome === "viral") {
    return { text: `+${compactCount(event.usersGained)} USERS`, tone: "cash" };
  }
  if (event.type === "MergeLordActivated") {
    return { text: `MERGE LORD ×${String(event.multiplier)}`, tone: "jackpot" };
  }
  return null;
}

/** Hunk ids that critted in a batch (their plain `+$X` accept pop is folded into the crit pop). */
export function critHunkIds(events: readonly DomainEvent[]): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const event of events) if (event.type === "HunkCritted") ids.add(event.hunkId);
  return ids;
}
