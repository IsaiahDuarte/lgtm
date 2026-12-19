/**
 * Offline Agent Shipping Summary dialog (`dialog.modal.is-sheet.offline-sum`, spec §2.7):
 * top-layer modal shown on boot when the player returns after ≥ 2 min with an active autonomous
 * agent report. Full-screen sheet with sticky footer on phones (< 40rem), 34rem centred dialog on
 * desktop. 4 stat tiles count up 0 → N over 900 ms (instant under reduced motion). Focus lands on
 * the single approve-fill "Back to work" CTA; Esc and backdrop click close it cleanly.
 */
import { button, el, icon, writeHidden, writeText } from "./dom";
import {
  buildOfflineSummaryModel,
  formatTileValueAt,
  OFFLINE_COUNTUP_MS,
  shouldShowOfflineDialog,
} from "./offline-summary-model";
import type {
  OfflineStatTile,
  OfflineSummaryInput,
  OfflineSummaryModel,
} from "./offline-summary-model";

export interface OfflineSummaryOptions {
  readonly isReducedMotion: () => boolean;
  readonly onShown?: (heroSpoken: string) => void;
  readonly onClosed?: () => void;
}

export interface OfflineSummaryView {
  readonly element: HTMLDialogElement;
  show(summary: OfflineSummaryInput): boolean;
  close(): void;
  destroy(): void;
}

interface DialogNodes {
  readonly dialog: HTMLDialogElement;
  readonly duration: HTMLSpanElement;
  readonly hero: HTMLParagraphElement;
  readonly tilesList: HTMLUListElement;
  readonly featsSec: HTMLElement;
  readonly featsList: HTMLUListElement;
  readonly cta: HTMLButtonElement;
}

interface TileBinding {
  readonly tile: OfflineStatTile;
  readonly valueEl: HTMLSpanElement;
}

function buildDialogNodes(onClose: () => void): DialogNodes {
  const dialog = el("dialog", "modal is-sheet offline-sum");
  dialog.tabIndex = -1;
  dialog.setAttribute("aria-labelledby", "offline-sum-title");
  const head = el("header", "modal-head offline-head");
  const title = el("h2", "modal-title offline-eyebrow", "While you were gone");
  title.id = "offline-sum-title";
  const duration = el("span", "offline-dur num");
  const closeBtn = button("icon-btn");
  closeBtn.setAttribute("aria-label", "Close offline summary");
  closeBtn.append(icon("x", "icon-sm"));
  closeBtn.addEventListener("click", onClose);
  head.append(icon("mug", "icon-sm"), title, el("span", "spacer"), duration, closeBtn);
  const hero = el("p", "offline-hero");
  const tilesList = el("ul", "offline-tiles");
  tilesList.setAttribute("aria-label", "Offline totals");
  const featsSec = el("section", "offline-feats");
  const featsList = el("ul", "offline-feat-list");
  featsSec.append(el("h3", "offline-feats-h", "Shipped while you slept:"), featsList);
  const body = el("div", "modal-body offline-body");
  body.append(hero, tilesList, featsSec);
  const foot = el("footer", "modal-foot");
  const cta = button("tactile-btn tactile-approve offline-cta", "Back to work");
  cta.addEventListener("click", onClose);
  foot.append(cta);
  dialog.append(head, body, foot);
  return { dialog, duration, hero, tilesList, featsSec, featsList, cta };
}

function buildTileItem(tile: OfflineStatTile): {
  readonly li: HTMLLIElement;
  readonly val: HTMLSpanElement;
} {
  const li = el("li", "offline-tile");
  li.dataset["tone"] = tile.tone;
  const valRow = el("span", "offline-tile-row");
  const val = el("span", "offline-tile-val num");
  valRow.append(val);
  if (tile.iconId !== null) valRow.append(icon(tile.iconId, "icon-sm offline-tile-ico"));
  li.append(valRow, el("span", "offline-tile-lbl", tile.label));
  if (tile.sub !== null) li.append(el("span", "offline-tile-sub", tile.sub));
  return { li, val };
}

function renderHero(container: HTMLParagraphElement, model: OfflineSummaryModel): void {
  container.replaceChildren(
    ...model.heroSegments.map((seg) => {
      if (seg.tone === "plain") return document.createTextNode(seg.text);
      const span = el("span", "offline-em num", seg.text);
      span.dataset["tone"] = seg.tone;
      return span;
    }),
  );
}

function renderFeatures(
  section: HTMLElement,
  list: HTMLUListElement,
  features: readonly string[],
): void {
  writeHidden(section, features.length === 0);
  list.replaceChildren(
    ...features.map((title) => {
      const li = el("li", "offline-feat");
      li.append(icon("check", "icon-xs offline-feat-ico"), el("span", "offline-feat-txt", title));
      return li;
    }),
  );
}

class OfflineSummaryController implements OfflineSummaryView {
  readonly element: HTMLDialogElement;
  private readonly nodes: DialogNodes;
  private rafId: number | null = null;
  private bindings: readonly TileBinding[] = [];

  constructor(private readonly options: OfflineSummaryOptions) {
    this.nodes = buildDialogNodes(() => {
      this.close();
    });
    this.element = this.nodes.dialog;
    this.element.addEventListener("click", this.onBackdropClick);
    this.element.addEventListener("close", this.onCloseEvent);
  }

  show(summary: OfflineSummaryInput): boolean {
    if (!shouldShowOfflineDialog(summary)) return false;
    const { agent } = summary;
    if (agent === undefined || agent === null) return false;
    const model = buildOfflineSummaryModel(summary, agent);
    this.renderModel(model);
    if (!this.element.isConnected) document.body.append(this.element);
    if (!this.element.open) this.element.showModal();
    this.nodes.dialog.focus();
    this.startCountUp();
    this.options.onShown?.(model.heroSpoken);
    return true;
  }

  close(): void {
    this.stopCountUp();
    if (this.element.open) this.element.close();
  }

  destroy(): void {
    this.stopCountUp();
    this.element.removeEventListener("click", this.onBackdropClick);
    this.element.removeEventListener("close", this.onCloseEvent);
    this.close();
    this.element.remove();
  }

  private renderModel(model: OfflineSummaryModel): void {
    writeText(this.nodes.duration, model.durationLabel);
    renderHero(this.nodes.hero, model);
    const items = model.tiles.map((tile) => {
      const built = buildTileItem(tile);
      return { li: built.li, binding: { tile, valueEl: built.val } };
    });
    this.bindings = items.map((entry) => entry.binding);
    this.nodes.tilesList.replaceChildren(...items.map((entry) => entry.li));
    renderFeatures(this.nodes.featsSec, this.nodes.featsList, model.features);
    writeText(this.nodes.cta, model.ctaLabel);
  }

  private startCountUp(): void {
    this.stopCountUp();
    if (this.options.isReducedMotion()) {
      this.paintTiles(1);
      return;
    }
    const startMs = performance.now();
    const tick = (nowMs: number): void => {
      const progress = Math.min(1, (nowMs - startMs) / OFFLINE_COUNTUP_MS);
      this.paintTiles(progress);
      if (progress < 1) this.rafId = requestAnimationFrame(tick);
      else this.rafId = null;
    };
    this.paintTiles(0);
    this.rafId = requestAnimationFrame(tick);
  }

  private paintTiles(progress01: number): void {
    for (const { tile, valueEl } of this.bindings) {
      writeText(valueEl, formatTileValueAt(tile, progress01));
    }
  }

  private stopCountUp(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private readonly onBackdropClick = (event: MouseEvent): void => {
    if (event.target === this.element) this.close();
  };

  private readonly onCloseEvent = (): void => {
    this.stopCountUp();
    this.options.onClosed?.();
  };
}

/** Creates the Offline Agent Shipping Summary dialog (`dialog.modal.is-sheet.offline-sum`). */
export function createOfflineSummary(options: OfflineSummaryOptions): OfflineSummaryView {
  return new OfflineSummaryController(options);
}

/** Shows a self-cleaning one-shot offline agent dialog; returns false if ineligible. */
export function openOfflineSummaryOnce(
  summary: OfflineSummaryInput,
  options: Omit<OfflineSummaryOptions, "onClosed">,
): boolean {
  const dialog = createOfflineSummary({
    ...options,
    onClosed: () => {
      dialog.destroy();
    },
  });
  if (dialog.show(summary)) return true;
  dialog.destroy();
  return false;
}
