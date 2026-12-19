/**
 * Quarterly OKR small detail dialog (`dialog.modal.okr-modal`, Spec §11).
 * Opened by tapping `.okr-pill` in `.org-ctrl`. Displays target, `.lane-bar` progress, mutator
 * name and effect on one line each, and time remaining.
 */
import { getEndlessOkr } from "../core/content/v9/endless-okrs";
import type { EndlessOkrMutatorDef } from "../core/content/v9/endless-okrs";
import { PLAYBOOKS } from "../core/content/v9/playbooks";
import { selectEndlessOrgView } from "../core/selectors/v9-selectors";
import type { GameState, QuarterlyOkrState } from "../core/state";
import { button, el, icon, writeAttr, writeStyle, writeText } from "./dom";
import type { UiView } from "./view";

export interface OkrModalView extends UiView {
  open(opener?: HTMLElement | null): void;
  close(): void;
}

interface OkrDom {
  readonly dialog: HTMLDialogElement;
  readonly title: HTMLHeadingElement;
  readonly target: HTMLParagraphElement;
  readonly progressText: HTMLSpanElement;
  readonly pctText: HTMLSpanElement;
  readonly bar: HTMLSpanElement;
  readonly fill: HTMLSpanElement;
  readonly mutName: HTMLSpanElement;
  readonly effectLine: HTMLParagraphElement;
  readonly timeLine: HTMLParagraphElement;
}

/** Formats OKR countdown seconds into compact `Xm YYs` or `Xs` readout. */
export function formatOkrRemaining(sec: number): string {
  const clamped = Math.max(0, Math.ceil(sec));
  const mins = Math.floor(clamped / 60);
  const rem = clamped % 60;
  return mins > 0 ? `${String(mins)}m ${String(rem).padStart(2, "0")}s` : `${String(rem)}s`;
}

/** Formats the active quarter mutator modifiers and recommended playbook on one line. */
export function formatOkrMutatorEffect(def: EndlessOkrMutatorDef | undefined): string {
  if (def === undefined) return "Active quarter mutator";
  const parts: string[] = [];
  if (def.modifiers.tokenRefillMult !== 1) {
    const pct = Math.round((def.modifiers.tokenRefillMult - 1) * 100);
    parts.push(`Tokens ${pct >= 0 ? "+" : ""}${String(pct)}%`);
  }
  if (def.modifiers.rewardMult !== 1) {
    const pct = Math.round((def.modifiers.rewardMult - 1) * 100);
    parts.push(`Reward +${String(pct)}%`);
  }
  parts.push(`Rec: ${PLAYBOOKS[def.recommendedPlaybook].name}`);
  return parts.join(" · ");
}

/** Computes clamped 0..1 progress ratio for a Quarterly OKR state. */
export function computeOkrProgressRatio(
  okr: QuarterlyOkrState,
  def: EndlessOkrMutatorDef | undefined,
): number {
  if (def?.metricKind === "max_incidents") return okr.failedIncidentsInQuarter === 0 ? 1 : 0;
  if (okr.target <= 0) return 1;
  return Math.max(0, Math.min(1, okr.progress / okr.target));
}

function buildOkrDom(onClose: () => void): OkrDom {
  const dialog = el("dialog", "modal okr-modal");
  dialog.setAttribute("aria-labelledby", "okr-modal-title");
  const head = el("header", "modal-head");
  const title = el("h2", "modal-title", "Q1 OKR");
  title.id = "okr-modal-title";
  const closeBtn = button("icon-btn");
  closeBtn.setAttribute("aria-label", "Close OKR details");
  closeBtn.append(icon("x", "icon-sm"));
  closeBtn.addEventListener("click", onClose);
  head.append(icon("flag", "icon-sm"), title, el("span", "spacer"), closeBtn);

  const target = el("p", "okr-target");
  const progressText = el("span", "num");
  const pctText = el("span", "num");
  const meta = el("div", "okr-progress-meta");
  meta.append(progressText, pctText);
  const bar = el("span", "lane-bar okr-bar");
  const fill = el("span", "lane-fill");
  bar.append(fill);
  const progressWrap = el("div", "okr-progress");
  progressWrap.append(meta, bar);

  const mutLine = el("p", "okr-mut-line");
  const mutName = el("span");
  mutLine.append(icon("alert", "icon-sm"), mutName);
  const effectLine = el("p", "okr-effect-line");
  const timeLine = el("p", "okr-time num");

  const body = el("div", "modal-body okr-body");
  body.append(target, progressWrap, mutLine, effectLine, timeLine);
  dialog.append(head, body);
  return { dialog, title, target, progressText, pctText, bar, fill, mutName, effectLine, timeLine };
}

class OkrModalController implements OkrModalView {
  readonly element: HTMLDialogElement;
  private readonly dom: OkrDom;
  private lastOkr: QuarterlyOkrState | null = null;
  private opener: HTMLElement | null = null;

  constructor() {
    this.dom = buildOkrDom(() => {
      this.close();
    });
    this.element = this.dom.dialog;
    this.element.addEventListener("click", this.onBackdropClick);
    this.element.addEventListener("close", this.onCloseEvent);
  }

  open(opener?: HTMLElement | null): void {
    if (this.lastOkr === null) return;
    this.syncOkr(this.lastOkr);
    const fallback = document.activeElement;
    this.opener = opener ?? (fallback instanceof HTMLElement ? fallback : null);
    if (!this.element.isConnected) document.body.append(this.element);
    if (!this.element.open) this.element.showModal();
  }

  close(): void {
    if (this.element.open) this.element.close();
  }

  update(state: GameState): void {
    const okr = selectEndlessOrgView(state).okr;
    this.lastOkr = okr;
    if (okr === null) {
      this.close();
      return;
    }
    if (this.element.open) this.syncOkr(okr);
  }

  destroy(): void {
    this.element.removeEventListener("click", this.onBackdropClick);
    this.element.removeEventListener("close", this.onCloseEvent);
    this.close();
    this.element.remove();
  }

  private syncOkr(okr: QuarterlyOkrState): void {
    const def = getEndlessOkr(okr.okrId);
    const ratio = computeOkrProgressRatio(okr, def);
    const pct = Math.round(ratio * 100);
    writeText(this.dom.title, `Q${String(okr.quarterIndex)} OKR`);
    writeText(this.dom.target, def?.goalSummary ?? okr.title);
    writeText(
      this.dom.progressText,
      def?.metricKind === "max_incidents"
        ? `Incidents: ${String(okr.failedIncidentsInQuarter)} / 0`
        : `${String(Math.round(okr.progress))} / ${String(okr.target)}`,
    );
    writeText(this.dom.pctText, `${String(pct)}%`);
    writeStyle(this.dom.fill, "--lane-p", ratio.toFixed(3));
    writeAttr(this.dom.bar, "data-done", ratio >= 1 ? "true" : null);
    writeText(this.dom.mutName, `Mutator: ${okr.title}`);
    writeText(this.dom.effectLine, formatOkrMutatorEffect(def));
    writeText(this.dom.timeLine, `Time left: ${formatOkrRemaining(okr.remainingSec)}`);
  }

  private readonly onBackdropClick = (event: MouseEvent): void => {
    if (event.target === this.element) this.close();
  };

  private readonly onCloseEvent = (): void => {
    if (this.opener?.isConnected) this.opener.focus();
    this.opener = null;
  };
}

/** Creates the V9 Quarterly OKR detail dialog (`dialog.modal.okr-modal`). */
export function createOkrModal(): OkrModalView {
  return new OkrModalController();
}
