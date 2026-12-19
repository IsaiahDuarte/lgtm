/**
 * Pure count-up easing and clock text shared by the Autopilot counters, the Ship Jackpot `+$X`
 * and the offline tiles (spec §3.2.4). Tabular figures come from the `.num` class in CSS.
 */

const SECONDS_PER_MINUTE = 60;

/** Ease-out cubic: fast start, gentle landing. `t` is clamped to 0..1. */
export function easeOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 1));
  return 1 - (1 - clamped) ** 3;
}

/** The value shown `elapsedMs` into a count from `from` to `to` over `durationMs` (0 = instant). */
export function countUpValue(
  from: number,
  to: number,
  elapsedMs: number,
  durationMs: number,
): number {
  if (durationMs <= 0) return to;
  return from + (to - from) * easeOutCubic(elapsedMs / durationMs);
}

/** `0:42` / `1:05` countdown text (never negative). */
export function clockText(seconds: number): string {
  const whole = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : 0));
  const minutes = Math.floor(whole / SECONDS_PER_MINUTE);
  const rest = whole % SECONDS_PER_MINUTE;
  return `${String(minutes)}:${String(rest).padStart(2, "0")}`;
}

/**
 * Smoothly chases a target number frame to frame: each `next(target, nowMs)` call returns the eased
 * value, restarting the ease whenever the target moves. Under reduced motion it snaps.
 */
export class CountUp {
  private from = 0;
  private to = 0;
  private startedAtMs = 0;

  constructor(private readonly durationMs: number) {}

  next(target: number, nowMs: number, reducedMotion: boolean): number {
    if (reducedMotion) {
      this.from = target;
      this.to = target;
      return target;
    }
    if (target !== this.to) {
      this.from = countUpValue(this.from, this.to, nowMs - this.startedAtMs, this.durationMs);
      this.to = target;
      this.startedAtMs = nowMs;
    }
    return countUpValue(this.from, this.to, nowMs - this.startedAtMs, this.durationMs);
  }
}
