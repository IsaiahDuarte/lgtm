/** Floating `+$` / `+XP` reward pops that rise out of the Clicker Dock on every paid click. */
import type { DomainEvent } from "../core/events";
import { el, writeStyle } from "./dom";
import { compactDollars } from "./objective-model";

const POP_LIFETIME_MS = 900;
const MAX_LIVE_POPS = 5;
const POP_LANES = 3;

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

/** The pop layer (`div.dock-pops`): spawns lane-staggered pops and removes them when they fade. */
export class DockPops {
  readonly element = el("div", "dock-pops");
  private count = 0;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  constructor() {
    this.element.setAttribute("aria-hidden", "true");
  }

  /** Spawns a pop for every paying event in the batch. */
  show(events: readonly DomainEvent[]): void {
    for (const event of events) {
      const text = popText(event);
      if (text !== null) this.spawn(text, event.type === "HunkAccepted" ? "cash" : "xp");
    }
  }

  destroy(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
  }

  private spawn(text: string, tone: "cash" | "xp"): void {
    if (this.element.childElementCount >= MAX_LIVE_POPS) this.element.firstElementChild?.remove();
    const pop = el("span", `dock-pop is-${tone}`, text);
    writeStyle(pop, "--lane", String(this.count % POP_LANES));
    this.count += 1;
    this.element.append(pop);
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      pop.remove();
    }, POP_LIFETIME_MS);
    this.timers.add(timer);
  }
}
