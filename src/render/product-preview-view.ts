/**
 * Mini Product Preview (`div.product-preview`): a wireframe of the live app beside the conveyor that
 * grows one glyph tile per shipped feature and pulses once when `ProductFeatureShipped` fires. On
 * phones CSS collapses it to a compact chip (latest glyphs + count) so the code keeps its space.
 * Tiles are rebuilt only when the feature list changes.
 */
import type { DomainEvent } from "../core/events";
import { getActivePrStageSnapshot } from "../core/selectors/stage-selectors";
import type { GameState } from "../core/state";
import { el, icon, writeAttr, writeClass, writeHidden, writeText } from "./dom";
import { buildProductPreview } from "./product-preview-model";
import type { ProductPreviewModel } from "./product-preview-model";

/** How long the "just shipped" pulse lasts. */
const PULSE_MS = 1200;

export interface ProductPreviewView {
  readonly element: HTMLDivElement;
  update(state: GameState, events: readonly DomainEvent[]): void;
  destroy(): void;
}

interface PreviewParts {
  readonly root: HTMLDivElement;
  readonly name: HTMLSpanElement;
  readonly count: HTMLSpanElement;
  readonly tiles: HTMLUListElement;
  readonly more: HTMLSpanElement;
}

function buildParts(): PreviewParts {
  const root = el("div", "product-preview");
  root.setAttribute("role", "img");
  const frame = el("div", "pp-frame");
  frame.setAttribute("aria-hidden", "true");
  const nav = el("div", "pp-nav");
  const dots = el("span", "pp-dots");
  dots.append(el("i"), el("i"), el("i"));
  const name = el("span", "pp-name");
  const count = el("span", "pp-count num");
  nav.append(dots, name, count);
  const tiles = el("ul", "pp-tiles");
  const more = el("span", "pp-more num");
  frame.append(nav, tiles, more);
  root.append(frame);
  return { root, name, count, tiles, more };
}

function syncTiles(parts: PreviewParts, model: ProductPreviewModel): void {
  const sig = model.tiles.map((tile) => tile.featureId).join("|");
  if (parts.tiles.dataset["sig"] === sig) return;
  parts.tiles.dataset["sig"] = sig;
  parts.tiles.replaceChildren(
    ...model.tiles.map((tile) => {
      const item = el("li", "pp-tile");
      item.append(icon(tile.iconId, "icon-sm"), el("span", "pp-tile-lbl", tile.label));
      return item;
    }),
  );
}

function render(parts: PreviewParts, model: ProductPreviewModel): void {
  writeHidden(parts.root, model.total === 0);
  writeAttr(parts.root, "aria-label", model.ariaLabel);
  writeText(parts.name, model.appName);
  writeText(parts.count, String(model.total));
  writeText(parts.more, model.hiddenCount > 0 ? `+${String(model.hiddenCount)}` : "");
  writeHidden(parts.more, model.hiddenCount === 0);
  syncTiles(parts, model);
}

/** Creates the preview; mount it beside the conveyor track. */
export function createProductPreview(): ProductPreviewView {
  const parts = buildParts();
  let pulseTimer: ReturnType<typeof setTimeout> | undefined;
  const pulse = (): void => {
    writeClass(parts.root, "is-pulse", false);
    parts.root.getBoundingClientRect();
    writeClass(parts.root, "is-pulse", true);
    clearTimeout(pulseTimer);
    pulseTimer = setTimeout(() => {
      writeClass(parts.root, "is-pulse", false);
    }, PULSE_MS);
  };
  return {
    element: parts.root,
    update(state, events) {
      const features = getActivePrStageSnapshot(state).productFeatures;
      render(parts, buildProductPreview(state.clock.act, features));
      if (events.some((event) => event.type === "ProductFeatureShipped")) pulse();
    },
    destroy() {
      clearTimeout(pulseTimer);
      parts.root.remove();
    },
  };
}
