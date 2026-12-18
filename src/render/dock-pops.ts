/** Floating `+$` / `+XP` / `-N ◆` pops that rise out of the Clicker Dock on clicks & spends. */
import type { DomainEvent } from "../core/events";
import { el, writeStyle } from "./dom";
import { compactDollars } from "./objective-model";

const POP_LIFETIME_MS = 900;
const MAX_LIVE_POPS = 6;
const POP_LANES = 3;

export type DockPopTone = "cash" | "xp" | "token";

export interface DockPopSpec {
  readonly text: string;
  readonly tone: DockPopTone;
}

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
 * All floating pops one domain event triggers: `-N ◆` for a token spend (a prompt, the one-time
 * Review charge), `+$X` only for a paying accept (a $0 Review accept never pops `+$0`), and
 * `+XP` for a caught bug or a clean review.
 */
export function popSpecs(event: DomainEvent): readonly DockPopSpec[] {
  if (event.type === "HunkStreamed" || event.type === "ReviewLineChecked") {
    return tokenPop(event.tokensSpent);
  }
  if (event.type === "HunkAccepted") {
    const cash: readonly DockPopSpec[] =
      event.bountyDollars > 0
        ? [{ text: `+${compactDollars(event.bountyDollars)}`, tone: "cash" }]
        : [];
    return [...tokenPop(event.tokensSpent), ...cash];
  }
  const text = popText(event);
  return text === null ? [] : [{ text, tone: "xp" }];
}

/** The pop layer (`div.dock-pops`): spawns lane-staggered pops and removes them when they fade. */
export class DockPops {
  readonly element = el("div", "dock-pops");
  private count = 0;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  constructor() {
    this.element.setAttribute("aria-hidden", "true");
  }

  /** Spawns a pop for every paying or token-spending event in the batch. */
  show(events: readonly DomainEvent[]): void {
    for (const event of events) {
      for (const spec of popSpecs(event)) {
        this.spawn(spec.text, spec.tone);
      }
    }
  }

  destroy(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
  }

  private spawn(text: string, tone: DockPopTone): void {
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
