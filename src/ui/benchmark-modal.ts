/**
 * Benchmark-Chart Parody Modal (`dialog.modal.bench`, V6 §3.3.4, V7 §5.2): triggered on
 * `ModelUnlocked` for all 4 Teraflop tier unlocks (`quill-chat`, `quill-agent`,
 * `quill-3-reasoning`, `quill-swarm`). Queued while any takeover, pending influencer surge choice
 * or other `<dialog>` is open; opens after a 1.5 s calm gap and auto-closes after 8 s if
 * untouched. The new tier's bar physically punches through the top frame line with a jagged crack.
 */
import { formatBenchmarkDelta, getModelBenchmark } from "../core/content/v6/benchmarks";
import type {
  BenchmarkBar,
  FormattedBenchmarkDelta,
  ModelBenchmarkDef,
} from "../core/content/v6/benchmarks";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { button, el, icon, writeStyle, writeText } from "./dom";
import type { UiView } from "./view";

export { formatBenchmarkDelta };
export type { FormattedBenchmarkDelta };

/** Calm delay before opening a queued benchmark card (spec §3.3.4). */
export const BENCHMARK_CALM_DELAY_MS = 1500;
/** Auto-close delay when the player hasn't interacted with the dialog (spec §3.3.4). */
export const BENCHMARK_AUTO_CLOSE_MS = 8000;
const BREAKOUT_OVER_SCALE_PCT = 40;
const BREAKOUT_OVER_CAP_PCT = 34;

export interface BenchmarkModalOptions {
  readonly isBlocked: () => boolean;
  readonly onShown?: (def: ModelBenchmarkDef) => void;
}

interface ModalNodes {
  readonly dialog: HTMLDialogElement;
  readonly tierIconSlot: HTMLSpanElement;
  readonly title: HTMLHeadingElement;
  readonly sub: HTMLParagraphElement;
  readonly chart: HTMLElement;
  readonly yTop: HTMLSpanElement;
  readonly bars: HTMLUListElement;
  readonly labels: HTMLDivElement;
  readonly speedDelta: HTMLSpanElement;
  readonly weightDelta: HTMLSpanElement;
  readonly foot: HTMLParagraphElement;
  readonly cta: HTMLButtonElement;
}

function buildChartNodes(): Pick<ModalNodes, "chart" | "yTop" | "bars" | "labels"> {
  const chart = el("figure", "bench-chart");
  chart.setAttribute("role", "img");
  const yTop = el("span", "bench-y-tick num");
  const yAxis = el("div", "bench-axis");
  yAxis.setAttribute("aria-hidden", "true");
  yAxis.append(yTop, el("span", "bench-y-tick num", "0"));
  const bars = el("ul", "bench-bars");
  const plot = el("div", "bench-plot");
  const capLine = el("i", "bench-cap-line");
  capLine.setAttribute("aria-hidden", "true");
  plot.append(capLine, bars);
  const labels = el("div", "bench-labels");
  chart.append(yAxis, plot, labels);
  return { chart, yTop, bars, labels };
}

function buildHeroNodes(): Pick<ModalNodes, "tierIconSlot" | "title" | "sub"> & {
  readonly hero: HTMLDivElement;
} {
  const hero = el("div", "bench-hero");
  const tierIconSlot = el("span", "bench-tier-slot");
  tierIconSlot.setAttribute("aria-hidden", "true");
  const title = el("h2", "bench-title");
  title.id = "bench-title";
  const sub = el("p", "bench-sub");
  const headingWrap = el("div", "bench-heading");
  headingWrap.append(title, sub);
  hero.append(tierIconSlot, headingWrap);
  return { hero, tierIconSlot, title, sub };
}

function buildDeltaRow(): {
  readonly row: HTMLParagraphElement;
  readonly speedDelta: HTMLSpanElement;
  readonly weightDelta: HTMLSpanElement;
} {
  const row = el("p", "bench-delta num");
  const speedWrap = el("span", "bench-delta-stat");
  const speedDelta = el("span", "bench-delta-text");
  speedWrap.append(icon("upg-speed", "icon-xs bench-delta-ico"), speedDelta);
  const sep = el("span", "bench-delta-sep", "·");
  sep.setAttribute("aria-hidden", "true");
  const weightWrap = el("span", "bench-delta-stat");
  const weightDelta = el("span", "bench-delta-text");
  weightWrap.append(icon("upg-context", "icon-xs bench-delta-ico"), weightDelta);
  row.append(speedWrap, sep, weightWrap);
  return { row, speedDelta, weightDelta };
}

function buildModalNodes(onClose: () => void): ModalNodes {
  const dialog = el("dialog", "modal bench");
  dialog.setAttribute("aria-labelledby", "bench-title");
  const head = el("header", "modal-head bench-head");
  const closeBtn = button("icon-btn");
  closeBtn.setAttribute("aria-label", "Close benchmark chart");
  closeBtn.append(icon("x", "icon-sm"));
  closeBtn.addEventListener("click", onClose);
  head.append(
    icon("benchmark", "icon-sm bench-ico"),
    el("span", "bench-eyebrow", "Model Benchmark"),
    el("span", "spacer"),
    closeBtn,
  );
  const { hero, tierIconSlot, title, sub } = buildHeroNodes();
  const chartNodes = buildChartNodes();
  const { row: deltaRow, speedDelta, weightDelta } = buildDeltaRow();
  const foot = el("p", "bench-foot");
  const body = el("div", "modal-body bench-body");
  body.append(hero, chartNodes.chart, deltaRow, foot);
  const footBar = el("footer", "modal-foot");
  const cta = button("tactile-btn tactile-approve bench-cta", "Ship it");
  cta.addEventListener("click", onClose);
  footBar.append(cta);
  dialog.append(head, body, footBar);
  return { dialog, tierIconSlot, title, sub, ...chartNodes, speedDelta, weightDelta, foot, cta };
}

function barRole(bar: BenchmarkBar): "comp" | "prev" | "new" {
  if (bar.isNewModel === true) return "new";
  if (bar.isPreviousTier === true) return "prev";
  return "comp";
}

/** Extra breakout bar height (% of plot height) above the 100% cap line, capped to avoid subtitle collisions. */
export function benchmarkBreakoutOverPct(bar: BenchmarkBar, cap: number): number {
  if (bar.breaksOut !== true || cap <= 0) return 0;
  return Math.min(
    BREAKOUT_OVER_CAP_PCT,
    Math.max(0, ((bar.value - cap) / cap) * BREAKOUT_OVER_SCALE_PCT),
  );
}

function buildBarColumn(bar: BenchmarkBar, cap: number, index: number): HTMLLIElement {
  const col = el("li", "bench-col");
  col.dataset["role"] = barRole(bar);
  if (bar.breaksOut === true) col.dataset["breakout"] = "true";
  const wrap = el("div", "bench-bar-wrap");
  const fill = el("div", "bench-bar");
  writeStyle(fill, "--v", String(bar.value));
  writeStyle(fill, "--cap", String(cap));
  writeStyle(fill, "--idx", String(index));
  writeStyle(fill, "--over", `${benchmarkBreakoutOverPct(bar, cap).toFixed(1)}%`);
  fill.append(el("span", "bench-val num", `${String(bar.value)}%`));
  wrap.append(fill);
  if (bar.breaksOut === true) {
    const crack = el("i", "bench-crack");
    crack.setAttribute("aria-hidden", "true");
    wrap.append(crack);
  }
  col.append(wrap);
  return col;
}

function buildBarLabel(bar: BenchmarkBar): HTMLSpanElement {
  const lbl = el("span", "bench-lbl", bar.label.replaceAll("-", "\u2011"));
  lbl.dataset["role"] = barRole(bar);
  return lbl;
}

function hasPendingSurgeChoice(state: GameState): boolean {
  const active = state.v6.surge.active;
  return active?.kind === "influencer_bug" && active.choice === null;
}

class BenchmarkModalController implements UiView {
  readonly element: HTMLDialogElement;
  private readonly nodes: ModalNodes;
  private readonly queue: ModelBenchmarkDef[] = [];
  private readonly seenIds = new Set<string>();
  private calmTimer: ReturnType<typeof setTimeout> | undefined;
  private autoCloseTimer: ReturnType<typeof setTimeout> | undefined;
  private opener: HTMLElement | null = null;
  private surgeChoicePending = false;

  constructor(private readonly options: BenchmarkModalOptions) {
    this.nodes = buildModalNodes(() => {
      this.close();
    });
    this.element = this.nodes.dialog;
    this.element.addEventListener("click", this.onBackdropClick);
    this.element.addEventListener("close", this.onCloseEvent);
    this.element.addEventListener("pointerdown", this.cancelAutoClose);
    this.element.addEventListener("keydown", this.cancelAutoClose);
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.surgeChoicePending = hasPendingSurgeChoice(state);
    for (const event of events) {
      if (event.type !== "ModelUnlocked" || this.seenIds.has(event.modelId)) continue;
      const def = getModelBenchmark(event.modelId);
      if (def === null) continue;
      this.seenIds.add(event.modelId);
      this.queue.push(def);
    }
    this.syncSchedule();
  }

  destroy(): void {
    this.clearTimers();
    this.element.removeEventListener("click", this.onBackdropClick);
    this.element.removeEventListener("close", this.onCloseEvent);
    this.element.removeEventListener("pointerdown", this.cancelAutoClose);
    this.element.removeEventListener("keydown", this.cancelAutoClose);
    this.close();
    this.element.remove();
  }

  private isBusy(): boolean {
    if (this.element.open || this.surgeChoicePending || this.options.isBlocked()) return true;
    return document.querySelector("dialog[open]") !== null;
  }

  private syncSchedule(): void {
    if (this.queue.length === 0 || this.isBusy()) {
      clearTimeout(this.calmTimer);
      this.calmTimer = undefined;
      return;
    }
    this.calmTimer ??= setTimeout(() => {
      this.calmTimer = undefined;
      this.openNext();
    }, BENCHMARK_CALM_DELAY_MS);
  }

  private openNext(): void {
    if (this.isBusy()) return;
    const next = this.queue.shift();
    if (next === undefined) return;
    this.renderDef(next);
    const active = document.activeElement;
    this.opener = active instanceof HTMLElement ? active : null;
    if (!this.element.isConnected) document.body.append(this.element);
    this.element.showModal();
    this.nodes.cta.focus();
    this.options.onShown?.(next);
    this.autoCloseTimer = setTimeout(() => {
      this.autoCloseTimer = undefined;
      this.close();
    }, BENCHMARK_AUTO_CLOSE_MS);
  }

  private renderDef(def: ModelBenchmarkDef): void {
    this.nodes.tierIconSlot.replaceChildren(icon(`tier-${def.role}`, "bench-tier-ico"));
    writeText(this.nodes.title, def.title);
    writeText(this.nodes.sub, def.benchmarkName);
    writeText(this.nodes.yTop, String(def.yAxisCap));
    this.nodes.chart.setAttribute("aria-label", def.summaryText);
    const maxOver = Math.max(
      0,
      ...def.bars.map((bar) => benchmarkBreakoutOverPct(bar, def.yAxisCap)),
    );
    writeStyle(this.nodes.chart, "--over-max", maxOver.toFixed(1));
    this.nodes.bars.replaceChildren(
      ...def.bars.map((bar, index) => buildBarColumn(bar, def.yAxisCap, index)),
    );
    this.nodes.labels.replaceChildren(...def.bars.map((bar) => buildBarLabel(bar)));
    const delta = formatBenchmarkDelta(def.delta);
    writeText(this.nodes.speedDelta, delta.speedText);
    writeText(this.nodes.weightDelta, delta.weightText);
    writeText(this.nodes.foot, def.footnote);
  }

  private close(): void {
    this.cancelAutoClose();
    if (this.element.open) this.element.close();
  }
  private clearTimers(): void {
    clearTimeout(this.calmTimer);
    this.calmTimer = undefined;
    this.cancelAutoClose();
  }
  private readonly cancelAutoClose = (): void => {
    clearTimeout(this.autoCloseTimer);
    this.autoCloseTimer = undefined;
  };
  private readonly onBackdropClick = (event: MouseEvent): void => {
    if (event.target === this.element) this.close();
  };
  private readonly onCloseEvent = (): void => {
    this.cancelAutoClose();
    if (this.opener?.isConnected) this.opener.focus();
    this.opener = null;
    this.syncSchedule();
  };
}
/** Creates the Benchmark-Chart Parody Modal (`dialog.modal.bench`, spec §3.3.4, V7 §5.2). */
export function createBenchmarkModal(options: BenchmarkModalOptions): UiView {
  return new BenchmarkModalController(options);
}
