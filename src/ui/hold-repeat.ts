/**
 * Tap to buy once, hold to keep buying (accelerating), like Rico's Haul's upgrade rows. A tap buys on
 * `click`, so a finger that starts a scroll (pointercancel, no click) never buys by accident; a press
 * held past `HOLD_DELAY_MS` buys and repeats until release, and swallows the click that follows.
 * Delegated: `resolve` maps the pressed element to a step (or null), so rows may be rebuilt mid-hold.
 */

/** One purchase attempt; return true to keep repeating, false to stop. */
export type HoldStep = () => boolean;

/** Maps the pressed element to its purchase step (null: not a buy target). */
export type HoldResolver = (target: Element) => HoldStep | null;

const HOLD_DELAY_MS = 380;
const FIRST_INTERVAL_MS = 160;
const MIN_INTERVAL_MS = 50;
const ACCELERATION = 0.85;

class HoldRepeat {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private held = false;

  constructor(private readonly resolve: HoldResolver) {}

  readonly stop = (): void => {
    clearTimeout(this.timer);
    this.timer = undefined;
  };

  readonly onDown = (event: PointerEvent): void => {
    this.stop();
    this.held = false;
    if (event.button !== 0 || !(event.target instanceof Element)) return;
    const step = this.resolve(event.target);
    if (!step) return;
    this.timer = setTimeout(() => {
      this.held = true;
      this.run(step, FIRST_INTERVAL_MS);
    }, HOLD_DELAY_MS);
  };

  /** Keyboard activation (Enter / Space) arrives as a click with detail 0: always one purchase. */
  readonly onClick = (event: MouseEvent): void => {
    const wasHeld = this.held && event.detail !== 0;
    this.held = false;
    this.stop();
    if (wasHeld || !(event.target instanceof Element)) return;
    this.resolve(event.target)?.();
  };

  private run(step: HoldStep, nextDelay: number): void {
    if (!step()) {
      this.stop();
      return;
    }
    this.timer = setTimeout(() => {
      this.run(step, Math.max(MIN_INTERVAL_MS, nextDelay * ACCELERATION));
    }, nextDelay);
  }
}

/** Binds tap / hold-to-repeat on `root`; returns the cleanup that removes every listener. */
export function bindHoldToRepeat(root: HTMLElement, resolve: HoldResolver): () => void {
  const hold = new HoldRepeat(resolve);
  root.addEventListener("pointerdown", hold.onDown);
  root.addEventListener("pointerleave", hold.stop);
  root.addEventListener("click", hold.onClick);
  window.addEventListener("pointerup", hold.stop);
  window.addEventListener("pointercancel", hold.stop);
  window.addEventListener("blur", hold.stop);
  return () => {
    hold.stop();
    root.removeEventListener("pointerdown", hold.onDown);
    root.removeEventListener("pointerleave", hold.stop);
    root.removeEventListener("click", hold.onClick);
    window.removeEventListener("pointerup", hold.stop);
    window.removeEventListener("pointercancel", hold.stop);
    window.removeEventListener("blur", hold.stop);
  };
}
