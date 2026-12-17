/**
 * Desk + live product preview strip (`section.desk`): low-glare SVG desk scene (cloned from the
 * icon sprite once it loads) whose window sky
 * tracks the in-game clock and coffee mug tracks the Flow meter, plus the Claims Portal preview
 * card on the right. Every update uses guarded DOM writes (zero idle mutations).
 */
import type { GameState } from "../core/state";
import { COFFEE_STEPS, previewFeatures, quantizeLevel } from "./desk-model";
import { button, el, writeAttr, writeHidden, writeText } from "./dom";
import { findTicket } from "./hunk-meta";
import { skyPhaseForDayTime } from "./sky";
import type { RenderView } from "./view";

const MAX_NAV_ITEMS = 3;
const MAX_PREVIEW_ROWS = 4;
const COFFEE_Y_FULL = 61.6;
const COFFEE_Y_EMPTY = 69.4;
const STEAM_MIN_LEVEL = 0.15;
/** Static scene markup lives in the precached icon sprite (`ui/icons.svg`), not in JS. */
const SCENE_ID = "desk-scene";

/** The live copy's gradient id (the sprite's own `desk-sky` sits unrendered in the hidden sprite). */
const LIVE_SKY_ID = "desk-sky-live";

/** Optional callbacks for interactive desk elements. */
export interface DeskCallbacks {
  readonly onPreviewClick?: () => void;
}

/** Desk strip view; expose `attachBannerZone` so Squawk banners clip inside `--desk-h`. */
export interface DeskView extends RenderView {
  attachBannerZone(zone: HTMLElement): void;
}

interface PreviewNodes {
  readonly button: HTMLButtonElement;
  readonly navItems: readonly HTMLElement[];
  readonly rows: readonly HTMLElement[];
  readonly cta: HTMLSpanElement;
  readonly tag: HTMLSpanElement;
  readonly title: HTMLSpanElement;
}

function createArtSvg(): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "desk-art");
  svg.setAttribute("viewBox", "0 0 272 88");
  svg.setAttribute("preserveAspectRatio", "xMinYMax meet");
  svg.setAttribute("aria-hidden", "true");
  return svg;
}

/**
 * Clones the sprite's desk scene into `svg` once the sprite has loaded; returns the coffee ellipse
 * (null until then). Sky colours and which props show are CSS rules keyed on the svg's data attrs.
 */
function mountScene(svg: SVGSVGElement): Element | null {
  const scene = document.getElementById(SCENE_ID);
  if (!scene) return null;
  svg.replaceChildren(...Array.from(scene.children, (child) => child.cloneNode(true)));
  svg.querySelector("linearGradient")?.setAttribute("id", LIVE_SKY_ID);
  svg.querySelector(".sky")?.setAttribute("fill", `url(#${LIVE_SKY_ID})`);
  return svg.querySelector(".coffee");
}

function buildPreview(onClick?: () => void): PreviewNodes {
  const previewButton = button("preview-btn");
  const bar = el("span", "preview-bar");
  bar.setAttribute("aria-hidden", "true");
  bar.append(el("i"), el("i"), el("i"));
  const body = el("span", "preview-body");
  body.setAttribute("aria-hidden", "true");
  const nav = el("span", "preview-nav");
  const navItems = Array.from({ length: MAX_NAV_ITEMS }, () => el("i"));
  nav.append(...navItems);
  const main = el("span", "preview-main");
  const rows = Array.from({ length: MAX_PREVIEW_ROWS }, () => el("span", "row"));
  const cta = el("span", "cta");
  const title = el("span", "preview-title", "Claims");
  main.append(title, ...rows, cta);
  const tag = el("span", "preview-tag", "v0.0");
  body.append(nav, main, tag);
  previewButton.append(bar, body);
  if (onClick) previewButton.addEventListener("click", onClick);
  return { button: previewButton, navItems, rows, cta, tag, title };
}

function updateDesk(svg: SVGSVGElement, coffee: Element, state: GameState): void {
  const phase = skyPhaseForDayTime(state.clock.dayTimeSec);
  const level = quantizeLevel(state.flow.meter, COFFEE_STEPS);
  const flag = (on: boolean): string | null => (on ? "true" : null);
  writeAttr(svg, "data-sky", phase);
  writeAttr(svg, "data-coffee", flag(level > 0));
  writeAttr(svg, "data-steam", flag(level >= STEAM_MIN_LEVEL));
  writeAttr(svg, "data-mug2", flag(phase === "night" || state.clock.act >= 2));
  const coffeeY = COFFEE_Y_EMPTY - (COFFEE_Y_EMPTY - COFFEE_Y_FULL) * level;
  writeAttr(coffee, "cy", coffeeY.toFixed(1));
}

function updatePreview(preview: PreviewNodes, state: GameState): void {
  const { act } = state.clock;
  const shipped = state.sprint.shippedTicketIds.filter((id) => findTicket(id)?.act === act);
  const features = previewFeatures(shipped.length, act);
  writeAttr(preview.button, "aria-label", features.ariaLabel);
  writeText(preview.title, features.title);
  writeText(preview.tag, features.version);
  preview.navItems.forEach((item, index) => {
    writeHidden(item, index >= features.navItems);
  });
  preview.rows.forEach((row, index) => {
    writeHidden(row, index >= features.rows);
  });
  writeHidden(preview.cta, !features.hasCta);
}

/** Creates the desk + live product preview strip (`section.desk`). */
export function createDeskView(callbacks: DeskCallbacks = {}): DeskView {
  const element = el("section", "desk");
  element.setAttribute("aria-label", "Your desk");
  const svg = createArtSvg();
  let coffee: Element | null = null;
  const preview = buildPreview(callbacks.onPreviewClick);
  element.append(svg, preview.button);

  return {
    element,
    attachBannerZone(zone) {
      element.append(zone);
    },
    update(state) {
      writeAttr(element, "data-act", String(state.clock.act));
      writeAttr(element, "data-chaos", state.story.layoffsOccurred ? "true" : null);
      coffee ??= mountScene(svg);
      if (coffee) updateDesk(svg, coffee, state);
      updatePreview(preview, state);
    },
    destroy() {
      element.remove();
    },
  };
}
