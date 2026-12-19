/**
 * Era 3 live ARR sparkline (spec §3.3.2): an inline SVG polyline over a 60-sample ring buffer of
 * `state.product.arr`, sampled in `update` once ≥ 1 s of `clock.elapsedSec` has passed (no timer,
 * no RAF). The exact current ARR and `+$2.1K/s` rate sit beside it; the spoken label is recomputed
 * at most every 5 s. A trend glance: no axes.
 */
import type { GameState } from "../core/state";
import { el, writeAttr, writeText } from "./dom";
import { compactDollars } from "./objective-model";

export const SPARK_SAMPLES = 60;
const SAMPLE_EVERY_SEC = 1;
const LABEL_EVERY_SEC = 5;
const VIEW_W = 240;
const VIEW_H = 28;
const SVG_NS = "http://www.w3.org/2000/svg";

/** Fixed-size ring buffer of ARR samples taken at ≥ 1 s game-time steps. */
export class ArrSampler {
  private readonly samples: number[] = [];
  private lastAtSec = Number.NEGATIVE_INFINITY;

  /** Records `arr` when a second has passed since the last sample; returns whether it did. */
  push(elapsedSec: number, arr: number): boolean {
    if (elapsedSec < this.lastAtSec) this.lastAtSec = Number.NEGATIVE_INFINITY;
    if (elapsedSec - this.lastAtSec < SAMPLE_EVERY_SEC) return false;
    this.lastAtSec = elapsedSec;
    this.samples.push(arr);
    if (this.samples.length > SPARK_SAMPLES) this.samples.shift();
    return true;
  }

  values(): readonly number[] {
    return this.samples;
  }
}

/** `x,y x,y …` points scaled into a `w × h` box (flat mid-line for a constant series). */
export function sparkPoints(values: readonly number[], w = VIEW_W, h = VIEW_H): string {
  if (values.length === 0) return "";
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  const step = values.length > 1 ? w / (values.length - 1) : 0;
  return values
    .map((value, index) => {
      const y = span > 0 ? h - ((value - min) / span) * h : h / 2;
      return `${(index * step).toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

/** ARR gained per second over the last sample step. */
export function arrRatePerSec(values: readonly number[]): number {
  const last = values[values.length - 1];
  const prev = values[values.length - 2];
  return last === undefined || prev === undefined ? 0 : (last - prev) / SAMPLE_EVERY_SEC;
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

  update(state: GameState): void {
    const elapsed = state.clock.elapsedSec;
    if (!this.sampler.push(elapsed, state.product.arr)) return;
    const values = this.sampler.values();
    const points = sparkPoints(values);
    writeAttr(this.line, "points", points);
    writeAttr(
      this.area,
      "points",
      `0,${String(VIEW_H)} ${points} ${String(VIEW_W)},${String(VIEW_H)}`,
    );
    writeText(this.value, compactDollars(state.product.arr));
    const rate = arrRatePerSec(values);
    writeText(this.rate, `${rate >= 0 ? "+" : "−"}${compactDollars(Math.abs(rate))}/s`);
    if (elapsed - this.labelAtSec < LABEL_EVERY_SEC && elapsed >= this.labelAtSec) return;
    this.labelAtSec = elapsed;
    writeAttr(this.element, "aria-label", sparkAriaLabel(values));
  }
}
