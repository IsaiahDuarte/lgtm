/**
 * Viral Surge Band (`section.surge-band`, `.app` grid row `surge`, spec §2.3): positive chaos that
 * never blocks the core loop. Front Page of Hacker Feed shows a capture %, a draining timer, a
 * rotating snarky roast and a neutral Autoscale key (`A`); An Influencer Tweeted Your Bug shows two
 * neutral choice keys. When a surge ends the summary (`+48.2K users · +$12.1K`) holds for 2.5 s,
 * then the band collapses. The dock never moves (the editor shrinks instead). Guarded writes only;
 * structure is rebuilt once per surge (or when a pending choice resolves).
 */
import type { DomainEvent } from "../core/events";
import { selectSurgeView } from "../core/selectors/v6-selectors";
import type { SurgeView } from "../core/selectors/v6-selectors";
import type { GameState } from "../core/state";
import {
  button,
  el,
  icon,
  shouldIgnoreShortcut,
  writeAttr,
  writeHidden,
  writeStyle,
  writeText,
} from "./dom";
import {
  SURGE_SUMMARY_MS,
  surgeBandModel,
  surgeStructureKey,
  surgeSummaryText,
} from "./surge-model";
import type { SurgeBandModel } from "./surge-model";
import type { UiContext, UiView } from "./view";

export interface SurgeBandOptions {
  /** True while a takeover owns the editor: Autoscale pauses (core pauses the timer too). */
  readonly isTakeoverActive: () => boolean;
}

interface BandNodes {
  readonly root: HTMLElement;
  readonly titleLong: HTMLSpanElement;
  readonly titleShort: HTMLSpanElement;
  readonly detailLong: HTMLSpanElement;
  readonly detailShort: HTMLSpanElement;
  readonly timer: HTMLSpanElement;
  readonly acts: HTMLDivElement;
  readonly summary: HTMLSpanElement;
  readonly roast: HTMLParagraphElement;
  readonly bar: HTMLElement;
}

function buildBand(): BandNodes {
  const root = el("section", "surge-band");
  root.setAttribute("aria-label", "Viral surge");
  root.hidden = true;
  const title = el("span", "surge-title");
  const titleLong = el("span", "surge-title-long");
  const titleShort = el("span", "surge-title-short");
  title.append(titleLong, titleShort);
  const detail = el("span", "surge-detail num");
  const detailLong = el("span", "surge-detail-long");
  const detailShort = el("span", "surge-detail-short");
  detail.append(detailLong, detailShort);
  const timer = el("span", "surge-timer num");
  const summary = el("span", "surge-summary num");
  summary.setAttribute("role", "status");
  const acts = el("div", "surge-acts");
  const row = el("div", "surge-row");
  row.append(icon("surge", "surge-icon"), title, detail, summary, timer, acts);
  const roast = el("p", "surge-roast");
  roast.setAttribute("aria-hidden", "true");
  const bar = el("i", "surge-bar");
  bar.setAttribute("aria-hidden", "true");
  root.append(row, roast, bar);
  return { root, titleLong, titleShort, detailLong, detailShort, timer, acts, summary, roast, bar };
}

function keyLabel(buttonEl: HTMLButtonElement, short: string, fxShort: string, long: string): void {
  const compact = el("span", "surge-key-short");
  compact.append(el("span", "surge-key-verb", short));
  if (fxShort !== "") compact.append(el("span", "surge-key-fx num", fxShort));
  buttonEl.append(compact, el("span", "surge-key-long", long));
}

class SurgeBand {
  readonly nodes = buildBand();
  private structureKey = "";
  private scaleKey: HTMLButtonElement | null = null;
  private view: SurgeView | null = null;
  private model: SurgeBandModel | null = null;
  private summaryTimer: ReturnType<typeof setTimeout> | undefined;
  private isSummary = false;

  constructor(
    private readonly ctx: UiContext,
    private readonly options: SurgeBandOptions,
  ) {
    document.addEventListener("keydown", this.onKeyDown);
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.noteEnded(events);
    const view = selectSurgeView(state);
    this.view = view;
    if (view !== null) this.isSummary = false;
    writeHidden(this.nodes.root, view === null && !this.isSummary);
    writeAttr(this.nodes.root, "data-phase", this.isSummary ? "summary" : "live");
    if (view === null) return;
    const model = surgeBandModel(view, this.options.isTakeoverActive());
    this.model = model;
    this.syncStructure(view, model);
    this.renderLive(model);
  }

  destroy(): void {
    clearTimeout(this.summaryTimer);
    document.removeEventListener("keydown", this.onKeyDown);
    this.nodes.root.remove();
  }

  private noteEnded(events: readonly DomainEvent[]): void {
    for (const event of events) {
      if (event.type !== "SurgeEnded" || event.kind === "product_hunt") continue;
      this.isSummary = true;
      writeText(this.nodes.summary, surgeSummaryText(event.usersGained, event.dollarsGained));
      clearTimeout(this.summaryTimer);
      this.summaryTimer = setTimeout(() => {
        this.isSummary = false;
        writeHidden(this.nodes.root, this.view === null);
        writeAttr(this.nodes.root, "data-phase", "live");
      }, SURGE_SUMMARY_MS);
    }
  }

  private syncStructure(view: SurgeView, model: SurgeBandModel): void {
    const key = surgeStructureKey(view);
    if (key === this.structureKey) return;
    this.structureKey = key;
    writeAttr(this.nodes.root, "data-kind", model.kind);
    this.scaleKey = null;
    if (model.autoscale !== null) {
      const scale = button("tactile-btn tactile-sm surge-key surge-scale");
      scale.setAttribute("aria-keyshortcuts", "A");
      scale.addEventListener("click", this.autoscale);
      this.scaleKey = scale;
      this.nodes.acts.replaceChildren(scale);
      return;
    }
    this.nodes.acts.replaceChildren(...this.choiceKeys(model));
  }

  private choiceKeys(model: SurgeBandModel): HTMLButtonElement[] {
    if (model.choice?.isPending !== true) return [];
    const { leanIn, leanInFx, patch, patchFx } = model.choice;
    const lean = button("tactile-btn tactile-sm surge-key surge-lean");
    keyLabel(lean, "Lean in", leanInFx, leanIn);
    lean.addEventListener("click", () => {
      this.ctx.dispatch({ type: "ResolveInfluencerBug", choice: "lean_in" });
    });
    const fix = button("tactile-btn tactile-sm surge-key surge-patch");
    keyLabel(fix, "Patch it", patchFx, patch);
    fix.addEventListener("click", () => {
      this.ctx.dispatch({ type: "ResolveInfluencerBug", choice: "patch" });
    });
    return [lean, fix];
  }

  private renderLive(model: SurgeBandModel): void {
    const { nodes } = this;
    writeText(nodes.titleLong, model.title);
    writeText(nodes.titleShort, model.titleShort);
    writeText(nodes.detailLong, model.detail);
    writeText(nodes.detailShort, model.detailShort);
    writeText(nodes.timer, model.timer);
    writeStyle(nodes.bar, "--p", model.ratio.toFixed(3));
    if (nodes.roast.textContent !== model.roast) {
      nodes.roast.textContent = model.roast;
      writeAttr(nodes.roast, "data-seq", nodes.roast.dataset["seq"] === "a" ? "b" : "a");
    }
    const scale = this.scaleKey;
    if (scale === null || model.autoscale === null) return;
    const { labelShort, fxShort, labelLong, isDisabled, spoken } = model.autoscale;
    if (scale.dataset["label"] !== labelLong) {
      scale.dataset["label"] = labelLong;
      scale.replaceChildren();
      keyLabel(scale, labelShort, fxShort, labelLong);
    }
    writeAttr(scale, "aria-disabled", isDisabled ? "true" : null);
    writeAttr(scale, "aria-label", spoken);
  }

  private readonly autoscale = (): void => {
    if (this.model?.autoscale?.isDisabled !== false) return;
    this.ctx.dispatch({ type: "AutoscaleSurge" });
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.key.toLowerCase() !== "a" || this.view === null || shouldIgnoreShortcut(event))
      return;
    if (this.nodes.root.closest("[inert]") !== null) return;
    if (this.model?.autoscale?.isDisabled !== false) return;
    event.preventDefault();
    this.autoscale();
  };
}

/** Creates the Surge Band; mount `element` in `.app` (it sets `grid-area: surge`). */
export function createSurgeBand(ctx: UiContext, options: SurgeBandOptions): UiView {
  const band = new SurgeBand(ctx, options);
  return {
    element: band.nodes.root,
    update: (state, events) => {
      band.update(state, events);
    },
    destroy: () => {
      band.destroy();
    },
  };
}
