/**
 * Clean Ship Jackpot slot-roll (spec §1.3.4): `div.ship-jackpot` laid absolutely over the conveyor
 * (same box, zero layout shift). On `ShipJackpot` the reel cycles ×2 ×3 ×5 ×10 on the shared
 * decelerating cadence, lands on the multiplier with a stamp, counts `+$X` up over 400 ms, holds
 * 1.6 s and fades. Reduced motion shows the final line at once for 2.8 s. The reel is aria-hidden
 * (the announcer reads the jackpot once).
 */
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { el, icon, writeAttr, writeHidden, writeText } from "./dom";
import { compactCount, compactDollars } from "./objective-model";
import { prNumber } from "./pipeline-model";
import { playReel, reelFrames } from "./reel-frames";

export const JACKPOT_FACES: readonly number[] = [2, 3, 5, 10];
const HOLD_MS = 1600;
const FADE_MS = 200;
const COUNT_MS = 400;
const COUNT_STEPS = 8;
const REDUCED_SHOW_MS = 2800;
const SECONDS_PER_MINUTE = 60;

/** `×5` face text. */
export function jackpotFaceText(mult: number): string {
  return `×${String(mult)}`;
}

function shipSubtitle(events: readonly DomainEvent[], state?: GameState): string {
  const shipped = events.find(
    (event): event is Extract<DomainEvent, { type: "TicketShipped" }> =>
      event.type === "TicketShipped",
  );
  if (shipped === undefined) return "";
  const n = prNumber(shipped.prId, shipped.ticketId);
  const users = `+${compactCount(Math.max(0, shipped.usersGained))} users`;
  const rate =
    state === undefined
      ? ""
      : ` · +${compactDollars(state.product.dollarsPerSec * SECONDS_PER_MINUTE)}/min`;
  return `Shipped PR #${n} · ${users}${rate}`;
}

export class ShipJackpot {
  readonly element = el("div", "ship-jackpot");
  private readonly face = el("span", "ship-jackpot-face num");
  private readonly bonus = el("span", "ship-jackpot-bonus num");
  private readonly sub = el("span", "ship-jackpot-sub num");
  private cancelReel: () => void = () => undefined;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  constructor(private readonly reducedMotion: () => boolean) {
    this.element.setAttribute("aria-hidden", "true");
    this.element.hidden = true;
    const reel = el("span", "ship-jackpot-reel");
    reel.append(this.face);
    const title = el("span", "ship-jackpot-title", "Clean ship jackpot");
    const main = el("span", "ship-jackpot-main");
    main.append(icon("jackpot", "icon-sm"), title, reel, this.bonus);
    this.sub.hidden = true;
    this.element.append(main, this.sub);
  }

  /** Starts a roll for the last `ShipJackpot` in the batch, if any. */
  update(events: readonly DomainEvent[], state?: GameState): void {
    let jackpot: Extract<DomainEvent, { type: "ShipJackpot" }> | null = null;
    for (const event of events) if (event.type === "ShipJackpot") jackpot = event;
    if (jackpot !== null) {
      this.roll(jackpot.multiplier, jackpot.bonusDollars, shipSubtitle(events, state));
    }
  }

  destroy(): void {
    this.reset();
    this.markHost(false);
    this.element.remove();
  }

  private markHost(active: boolean): void {
    const parent = this.element.parentElement;
    if (parent !== null) writeAttr(parent, "data-jackpot", active ? "true" : null);
  }

  private roll(mult: number, bonusDollars: number, subtitle: string): void {
    this.reset();
    writeHidden(this.element, false);
    this.markHost(true);
    writeAttr(this.element, "data-phase", "rolling");
    writeText(this.bonus, "");
    writeText(this.sub, subtitle);
    writeHidden(this.sub, subtitle === "");
    if (this.reducedMotion()) {
      this.land(mult, bonusDollars, false);
      this.later(REDUCED_SHOW_MS, () => {
        this.hide();
      });
      return;
    }
    this.cancelReel = playReel(reelFrames(JACKPOT_FACES, mult), (face, isLanding) => {
      writeText(this.face, jackpotFaceText(face));
      if (isLanding) this.land(mult, bonusDollars, true);
    });
  }

  private land(mult: number, bonusDollars: number, isAnimated: boolean): void {
    writeText(this.face, jackpotFaceText(mult));
    writeAttr(this.element, "data-phase", "landed");
    if (!isAnimated) {
      writeText(this.bonus, `+${compactDollars(bonusDollars)}`);
      return;
    }
    for (let step = 1; step <= COUNT_STEPS; step += 1) {
      this.later((COUNT_MS * step) / COUNT_STEPS, () => {
        const value = Math.round((bonusDollars * step) / COUNT_STEPS);
        writeText(this.bonus, `+${compactDollars(value)}`);
      });
    }
    this.later(COUNT_MS + HOLD_MS, () => {
      writeAttr(this.element, "data-phase", "leaving");
    });
    this.later(COUNT_MS + HOLD_MS + FADE_MS, () => {
      this.hide();
    });
  }

  private hide(): void {
    writeHidden(this.element, true);
    writeAttr(this.element, "data-phase", null);
    this.markHost(false);
  }

  private later(ms: number, run: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, ms);
    this.timers.add(timer);
  }

  private reset(): void {
    this.cancelReel();
    this.cancelReel = () => undefined;
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
  }
}
