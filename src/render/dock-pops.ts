/**
 * Floating `+$` / `+XP` / `-N ◆` pops anchored as a flex row ABOVE the Clicker Dock so they never
 * overlap each other or cover button labels. Caps visible pops at 2, coalesces same-tick cash,
 * XP, and token pops, and aggregates Autopilot cash pops to at most 1 per second.
 */
import type { DomainEvent } from "../core/events";
import { el } from "./dom";
import { compactDollars } from "./objective-model";
import { POP_LIFETIME_MS, critHunkIds, juicePopFor } from "./quirk-cues";
import type { DockPopSpec, DockPopTone } from "./quirk-cues";

export type { DockPopSpec, DockPopTone } from "./quirk-cues";

export const MAX_LIVE_POPS = 2;
export const AUTOPILOT_POP_INTERVAL_MS = 1000;

const TONE_PRIORITY: Readonly<Record<DockPopTone, number>> = {
  jackpot: 6,
  crit: 5,
  break: 4,
  combo: 3,
  cash: 2,
  xp: 1,
  token: 0,
};

/** Text of the floating reward pop for an event, or null when the event pays nothing visible. */
export function popText(event: DomainEvent): string | null {
  if (event.type === "HunkAccepted" && event.bountyDollars > 0) {
    return `+${compactDollars(event.bountyDollars)}`;
  }
  if ((event.type === "BugCaught" || event.type === "ReviewCompletedClean") && event.xpEarned > 0) {
    return `+${String(Math.round(event.xpEarned))} XP`;
  }
  return null;
}

function tokenPop(tokensSpent: number | undefined): readonly DockPopSpec[] {
  const spent = Math.round(tokensSpent ?? 0);
  return spent > 0 ? [{ text: `-${String(spent)} ◆`, tone: "token" }] : [];
}

/**
 * All floating pops one domain event triggers: `-N ◆` for a token spend, `+$X` for a paying
 * accept (excluding crits, which carry their own pop), and `+XP` for a caught bug or clean review.
 */
export function popSpecs(
  event: DomainEvent,
  critIds: ReadonlySet<string> = new Set(),
): readonly DockPopSpec[] {
  if (event.type === "HunkStreamed" || event.type === "ReviewLineChecked") {
    return tokenPop(event.tokensSpent);
  }
  if (event.type === "HunkAccepted") {
    const pays = event.bountyDollars > 0 && !critIds.has(event.hunkId);
    const cash: readonly DockPopSpec[] = pays
      ? [{ text: `+${compactDollars(event.bountyDollars)}`, tone: "cash" }]
      : [];
    return [...tokenPop(event.tokensSpent), ...cash];
  }
  const juice = juicePopFor(event);
  if (juice !== null) return [juice];
  const text = popText(event);
  return text === null ? [] : [{ text, tone: "xp" }];
}

function sumBatchBuckets(events: readonly DomainEvent[], critIds: ReadonlySet<string>) {
  let cashTotal = 0;
  let xpTotal = 0;
  let tokenTotal = 0;
  const juice: DockPopSpec[] = [];
  for (const event of events) {
    if (event.type === "HunkStreamed" || event.type === "ReviewLineChecked") {
      tokenTotal += Math.round(event.tokensSpent ?? 0);
      continue;
    }
    if (event.type === "HunkAccepted") {
      tokenTotal += Math.round(event.tokensSpent ?? 0);
      if (event.bountyDollars > 0 && !critIds.has(event.hunkId)) cashTotal += event.bountyDollars;
      continue;
    }
    const special = juicePopFor(event);
    if (special !== null) {
      juice.push(special);
      continue;
    }
    if (
      (event.type === "BugCaught" || event.type === "ReviewCompletedClean") &&
      event.xpEarned > 0
    ) {
      xpTotal += event.xpEarned;
    }
  }
  return { cashTotal, xpTotal, tokenTotal, juice };
}

/** Coalesces same-tick cash / XP / token pops and caps the batch at `MAX_LIVE_POPS` by priority. */
export function coalescePopSpecs(events: readonly DomainEvent[]): readonly DockPopSpec[] {
  const critIds = critHunkIds(events);
  const { cashTotal, xpTotal, tokenTotal, juice } = sumBatchBuckets(events, critIds);
  const merged: DockPopSpec[] = [...juice];
  if (cashTotal > 0) merged.push({ text: `+${compactDollars(cashTotal)}`, tone: "cash" });
  if (xpTotal > 0) merged.push({ text: `+${String(Math.round(xpTotal))} XP`, tone: "xp" });
  if (tokenTotal > 0) merged.push({ text: `-${String(tokenTotal)} ◆`, tone: "token" });
  merged.sort((a, b) => TONE_PRIORITY[b.tone] - TONE_PRIORITY[a.tone]);
  return merged.slice(0, MAX_LIVE_POPS);
}

/** Sums non-crit dollar payouts from `HunkAccepted` events for Autopilot 1/s aggregation. */
export function autopilotCashFromEvents(events: readonly DomainEvent[]): number {
  const critIds = critHunkIds(events);
  let total = 0;
  for (const event of events) {
    if (event.type === "HunkAccepted" && event.bountyDollars > 0 && !critIds.has(event.hunkId)) {
      total += event.bountyDollars;
    }
  }
  return total;
}

/** The pop layer (`div.dock-pops`): flex row above the dock, max 2 live pops, autopilot-throttled. */
export class DockPops {
  readonly element = el("div", "dock-pops");
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private autopilotCash = 0;
  private autopilotTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.element.setAttribute("aria-hidden", "true");
  }

  /** Spawns coalesced pops for the frame; aggregates cash pops at 1/s while Autopilot is active. */
  show(events: readonly DomainEvent[], isAutopilot = false): void {
    if (!isAutopilot) {
      this.flushAutopilot();
      for (const spec of coalescePopSpecs(events)) this.spawn(spec.text, spec.tone);
      return;
    }
    this.queueAutopilotCash(autopilotCashFromEvents(events));
    const critIds = critHunkIds(events);
    for (const event of events) {
      const special = juicePopFor(event);
      if (special !== null && !(event.type === "HunkAccepted" && critIds.has(event.hunkId))) {
        this.spawn(special.text, special.tone);
      }
    }
  }

  destroy(): void {
    clearTimeout(this.autopilotTimer);
    this.autopilotTimer = undefined;
    this.autopilotCash = 0;
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
  }

  /** Spawns one pop (also used by the combo meter), evicting the oldest beyond `MAX_LIVE_POPS`. */
  spawn(text: string, tone: DockPopTone): void {
    while (this.element.childElementCount >= MAX_LIVE_POPS) {
      this.element.firstElementChild?.remove();
    }
    const pop = el("span", `dock-pop is-${tone}`, text);
    this.element.append(pop);
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      pop.remove();
    }, POP_LIFETIME_MS[tone]);
    this.timers.add(timer);
  }

  private queueAutopilotCash(amount: number): void {
    if (amount <= 0) return;
    this.autopilotCash += amount;
    if (this.autopilotTimer !== undefined) return;
    this.autopilotTimer = setTimeout(() => {
      this.autopilotTimer = undefined;
      this.flushAutopilot();
    }, AUTOPILOT_POP_INTERVAL_MS);
  }

  private flushAutopilot(): void {
    clearTimeout(this.autopilotTimer);
    this.autopilotTimer = undefined;
    if (this.autopilotCash <= 0) return;
    const sum = this.autopilotCash;
    this.autopilotCash = 0;
    this.spawn(`+${compactDollars(sum)}`, "cash");
  }
}
