/**
 * Era 3 live ARR sparkline (spec §3.3.2): an inline SVG step polyline over a 60-sample ring buffer
 * of `state.product.arr`, sampled in `update` once ≥ 1 s of `clock.elapsedSec` has passed (seeded
 * immediately on Era 3 entry; no timer, no RAF). The exact current ARR and live `+$3.50K/min`
 * income rate (or muted `ship to earn` when `<= 0`) sit beside it; the spoken label carries the
 * trailing 60s % growth and is recomputed at most every 5 s. A trend glance: no axes.
 */
import type { GameState } from "../core/state";
import { el, writeAttr, writeClass, writeText } from "./dom";
import { compactDollars, formatLiveRatePerMin } from "./objective-model";

export const SPARK_SAMPLES = 60;
export const ZERO_RATE_LABEL = "ship to earn";
const SAMPLE_EVERY_SEC = 1;
const LABEL_EVERY_SEC = 5;
const VIEW_W = 240;
const VIEW_H = 28;
const STROKE_PAD = 1;
const SVG_NS = "http://www.w3.org/2000/svg";

/** Fixed-size ring buffer of ARR samples taken at ≥ 1 s game-time steps. */
export class ArrSampler {
  private readonly samples: number[] = [];
  private lastAtSec = Number.NEGATIVE_INFINITY;

  /** Clears buffered samples so the next Era 3 entry seeds sample 0 immediately. */
  reset(): void {
    this.samples.length = 0;
    this.lastAtSec = Number.NEGATIVE_INFINITY;
  }

  /** Records `arr` on initial seed or once ≥ 1 s has passed since the last sample. */
  push(elapsedSec: number, arr: number): boolean {
    if (elapsedSec < this.lastAtSec) this.reset();
    if (this.samples.length > 0 && elapsedSec - this.lastAtSec < SAMPLE_EVERY_SEC) return false;
    this.lastAtSec = elapsedSec;
    this.samples.push(arr);
    if (this.samples.length > SPARK_SAMPLES) this.samples.shift();
    return true;
  }

  values(): readonly number[] {
    return this.samples;
  }
}

/** True when the series has zero variance (empty, single sample, or all equal). */
export function isFlatSeries(values: readonly number[]): boolean {
  if (values.length <= 1) return true;
  const first = values[0];
  return values.every((value) => value === first);
}

/** `x,y x,y …` step-trend points scaled into `w × h` (flat baseline at bottom when span === 0). */
export function sparkPoints(values: readonly number[], w = VIEW_W, h = VIEW_H): string {
  if (values.length === 0) return "";
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  const baseY = h - STROKE_PAD;
  if (span <= 0) return `0.0,${baseY.toFixed(1)} ${w.toFixed(1)},${baseY.toFixed(1)}`;
  const step = w / (values.length - 1);
  const innerH = Math.max(1, h - STROKE_PAD * 2);
  const yOf = (value: number): number => baseY - ((value - min) / span) * innerH;
  const coords: string[] = [];
  let prevY = yOf(values[0] ?? min);
  coords.push(`0.0,${prevY.toFixed(1)}`);
  for (let index = 1; index < values.length; index += 1) {
    const x = (index * step).toFixed(1);
    const nextY = yOf(values[index] ?? min);
    if (nextY !== prevY) coords.push(`${x},${prevY.toFixed(1)}`);
    coords.push(`${x},${nextY.toFixed(1)}`);
    prevY = nextY;
  }
  return coords.join(" ");
}

/** Live income rate text in `/min` (matching the header), or muted `ship to earn` when `<= 0`. */
export function liveArrRateDisplay(dollarsPerSec: number): {
  readonly text: string;
  readonly isZero: boolean;
} {
  if (!Number.isFinite(dollarsPerSec) || dollarsPerSec <= 0) {
    return { text: ZERO_RATE_LABEL, isZero: true };
  }
  return { text: formatLiveRatePerMin(dollarsPerSec), isZero: false };
}

/** "Annual recurring revenue $412K, up 18 percent in the last minute". */
export function sparkAriaLabel(values: readonly number[]): string {
  const last = values[values.length - 1] ?? 0;
  const first = values[0] ?? 0;
  const change = first > 0 ? Math.round(((last - first) / first) * 100) : 0;
  const trend = change >= 0 ? `up ${String(change)}` : `down ${String(-change)}`;
  return `Annual recurring revenue ${compactDollars(last)}, ${trend} percent in the last minute`;
}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, cls: string): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  node.setAttribute("class", cls);
  return node;
}

export class ArrSparkline {
  readonly element = el("div", "arr-spark");
  private readonly sampler = new ArrSampler();
  private readonly chart = svg("svg", "arr-spark-svg");
  private readonly area = svg("polygon", "arr-spark-area");
  private readonly line = svg("polyline", "arr-spark-line");
  private readonly value = el("span", "arr-spark-value num");
  private readonly rate = el("span", "arr-spark-rate num");
  private labelAtSec = Number.NEGATIVE_INFINITY;

  constructor() {
    this.chart.setAttribute("viewBox", `0 0 ${String(VIEW_W)} ${String(VIEW_H)}`);
    this.chart.setAttribute("preserveAspectRatio", "none");
    this.chart.setAttribute("aria-hidden", "true");
    this.chart.append(this.area, this.line);
    this.element.setAttribute("role", "img");
    this.element.append(el("span", "arr-spark-lbl", "ARR"), this.value, this.chart, this.rate);
  }

  /** Resets buffered samples so the next Era 3 entry seeds sample 0 immediately. */
  reset(): void {
    this.sampler.reset();
    this.labelAtSec = Number.NEGATIVE_INFINITY;
  }

  update(state: GameState): void {
    writeText(this.value, compactDollars(state.product.arr));
    const liveRate = liveArrRateDisplay(state.product.dollarsPerSec);
    writeText(this.rate, liveRate.text);
    writeClass(this.rate, "is-zero", liveRate.isZero);

    const elapsed = state.clock.elapsedSec;
    if (!this.sampler.push(elapsed, state.product.arr)) return;
    const values = this.sampler.values();
    const flat = isFlatSeries(values);
    const points = sparkPoints(values);
    writeAttr(this.element, "data-flat", flat ? "true" : null);
    writeAttr(this.line, "points", points);
    writeAttr(
      this.area,
      "points",
      flat ? "" : `0,${String(VIEW_H)} ${points} ${String(VIEW_W)},${String(VIEW_H)}`,
    );
    if (elapsed - this.labelAtSec < LABEL_EVERY_SEC && elapsed >= this.labelAtSec) return;
    this.labelAtSec = elapsed;
    writeAttr(this.element, "aria-label", sparkAriaLabel(values));
  }
}
