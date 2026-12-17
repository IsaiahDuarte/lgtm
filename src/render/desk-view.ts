/**
 * Desk + live product preview strip (`section.desk`): low-glare SVG desk scene whose window sky
 * tracks the in-game clock and coffee mug tracks the Flow meter, plus the Claims Portal preview
 * card on the right. Every update uses guarded DOM writes (zero idle mutations).
 */
import type { GameState } from "../core/state";
import { COFFEE_STEPS, previewFeatures, quantizeLevel } from "./desk-model";
import { button, el, writeAttr, writeHidden, writeText } from "./dom";
import { skyPhaseForDayTime } from "./sky";
import type { SkyPhase } from "./sky";
import type { RenderView } from "./view";

const SVG_NS = "http://www.w3.org/2000/svg";
const MAX_NAV_ITEMS = 3;
const MAX_PREVIEW_ROWS = 4;
const COFFEE_Y_FULL = 61.6;
const COFFEE_Y_EMPTY = 69.4;
const STEAM_MIN_LEVEL = 0.15;
const CITY_PATH = "M15 58V47h8v-5h7v9h5V38h8v20h5V44h6v-4h6v18h5V48h7v-6h6v16h5v-8h5v8z";
const CODE_BARS: readonly (readonly [string, number, number, number])[] = [
  ["k", 143, 29, 10],
  ["f", 155, 29, 22],
  ["x", 147, 34.5, 30],
  ["s", 147, 40, 18],
  ["t", 167, 40, 12],
  ["k", 147, 45.5, 8],
  ["f", 157, 45.5, 26],
  ["x", 151, 51, 20],
  ["s", 143, 56.5, 6],
];
const STARS: readonly (readonly [number, number, number])[] = [
  [24, 15, 0.7],
  [37, 12, 0.6],
  [49, 21, 0.7],
  [61, 13, 0.5],
  [29, 27, 0.5],
];
const LIT_WINDOWS: readonly (readonly [number, number])[] = [
  [38, 42],
  [40.5, 48],
  [56, 46],
  [68, 51],
  [74, 45],
];

let skySeq = 0;

/** Optional callbacks for interactive desk elements. */
export interface DeskCallbacks {
  readonly onPreviewClick?: () => void;
}

/** Desk strip view; expose `attachBannerZone` so Squawk banners clip inside `--desk-h`. */
export interface DeskView extends RenderView {
  attachBannerZone(zone: HTMLElement): void;
}

interface DeskArtNodes {
  readonly svg: SVGSVGElement;
  readonly skyTop: SVGStopElement;
  readonly skyBottom: SVGStopElement;
  readonly sun: SVGCircleElement;
  readonly nightGroup: SVGGElement;
  readonly steam: SVGPathElement;
  readonly coffee: SVGEllipseElement;
  readonly extraMug: SVGGElement;
}

interface PreviewNodes {
  readonly button: HTMLButtonElement;
  readonly navItems: readonly HTMLElement[];
  readonly rows: readonly HTMLElement[];
  readonly cta: HTMLSpanElement;
  readonly tag: HTMLSpanElement;
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Readonly<Record<string, string | number>> = {},
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  return node;
}

function buildSkyDefs(gradientId: string): {
  readonly defs: SVGDefsElement;
  readonly skyTop: SVGStopElement;
  readonly skyBottom: SVGStopElement;
} {
  const defs = svgEl("defs");
  const grad = svgEl("linearGradient", { id: gradientId, x1: 0, y1: 0, x2: 0, y2: 1 });
  const skyTop = svgEl("stop", { offset: 0, class: "sky-day-top" });
  const skyBottom = svgEl("stop", { offset: 1, class: "sky-day-bottom" });
  grad.append(skyTop, skyBottom);
  defs.append(grad);
  return { defs, skyTop, skyBottom };
}

function buildNightGroup(): SVGGElement {
  const group = svgEl("g");
  group.append(
    svgEl("path", { class: "star", d: "M77 13.5a6 6 0 1 0 5.5 8.5 5 5 0 1 1-5.5-8.5z" }),
  );
  const stars = svgEl("g", { class: "star" });
  for (const [cx, cy, r] of STARS) stars.append(svgEl("circle", { cx, cy, r }));
  const lit = svgEl("g", { class: "lit" });
  for (const [x, y] of LIT_WINDOWS) lit.append(svgEl("rect", { x, y, width: 1.5, height: 1.5 }));
  group.append(stars, lit);
  return group;
}

function buildMonitor(): SVGGElement {
  const monitor = svgEl("g");
  monitor.append(
    svgEl("rect", { class: "screen ln2", x: 136.5, y: 22.5, width: 80, height: 46, rx: 3 }),
  );
  const code = svgEl("g", { class: "code-lines" });
  for (const [cls, x, y, width] of CODE_BARS) {
    code.append(svgEl("rect", { class: cls, x, y, width, height: 2, rx: 1 }));
  }
  monitor.append(code, svgEl("path", { class: "ln2", d: "M176.5 68.5v6M166 74.5h21" }));
  return monitor;
}

function buildDeskProps(): {
  readonly monitor: SVGGElement;
  readonly steam: SVGPathElement;
  readonly coffee: SVGEllipseElement;
  readonly mug: SVGGElement;
  readonly extraMug: SVGGElement;
} {
  const monitor = buildMonitor();
  const steam = svgEl("path", {
    class: "ln1",
    d: "M236 56c-1.5-2 1.5-3.5 0-5.5M241.5 56c-1.5-2 1.5-3.5 0-5.5",
  });
  const coffee = svgEl("ellipse", {
    class: "coffee",
    cx: 239,
    cy: COFFEE_Y_FULL,
    rx: 5.5,
    ry: 0.9,
  });
  const mug = svgEl("g");
  mug.append(
    steam,
    svgEl("path", { class: "mug ln2", d: "M232.5 60.5h13v10a3 3 0 0 1-3 3h-7a3 3 0 0 1-3-3z" }),
    svgEl("path", { class: "ln2", d: "M245.5 63h2a2.75 2.75 0 0 1 0 5.5h-2" }),
    coffee,
  );
  const extraMug = svgEl("g");
  extraMug.append(
    svgEl("path", {
      class: "mug ln2",
      d: "M253.5 64.5h9v7a2.5 2.5 0 0 1-2.5 2.5h-4a2.5 2.5 0 0 1-2.5-2.5z",
    }),
    svgEl("path", { class: "ln2", d: "M262.5 66.5h1.5a2 2 0 0 1 0 4h-1.5" }),
  );
  return { monitor, steam, coffee, mug, extraMug };
}

function buildDeskArt(): DeskArtNodes {
  skySeq += 1;
  const gradientId = `desk-sky-${String(skySeq)}`;
  const svg = svgEl("svg", {
    class: "desk-art",
    viewBox: "0 0 272 88",
    preserveAspectRatio: "xMinYMax meet",
    "aria-hidden": "true",
  });
  const { defs, skyTop, skyBottom } = buildSkyDefs(gradientId);
  const sun = svgEl("circle", { class: "sun", cx: 72, cy: 20, r: 5 });
  const nightGroup = buildNightGroup();
  const { monitor, steam, coffee, mug, extraMug } = buildDeskProps();
  svg.append(
    defs,
    svgEl("rect", { x: 14.5, y: 8.5, width: 74, height: 50, rx: 2, fill: `url(#${gradientId})` }),
    sun,
    svgEl("path", { class: "city", d: CITY_PATH }),
    nightGroup,
    svgEl("rect", { class: "ln2", x: 14.5, y: 8.5, width: 74, height: 50, rx: 2 }),
    svgEl("path", { class: "ln1", d: "M51.5 8.5v50M14.5 33.5h74" }),
    svgEl("path", { class: "ln2", d: "M10.5 61.5h82" }),
    svgEl("rect", { class: "top", x: 0, y: 74.5, width: 272, height: 13.5 }),
    svgEl("path", { class: "ln2", d: "M0 74.5h272" }),
    svgEl("path", { class: "glow", d: "M121 42l-10 32.5h36z" }),
    svgEl("path", { class: "ln2", d: "M99 74.5h13M105.5 74.5V52l11-15" }),
    svgEl("path", { class: "fill ln2", d: "M110.5 33l15 6.5-5.5 6z" }),
    monitor,
    mug,
    extraMug,
  );
  return { svg, skyTop, skyBottom, sun, nightGroup, steam, coffee, extraMug };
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
  main.append(el("span", "preview-title", "Claims"), ...rows, cta);
  const tag = el("span", "preview-tag", "v0.0");
  body.append(nav, main, tag);
  previewButton.append(bar, body);
  if (onClick) previewButton.addEventListener("click", onClick);
  return { button: previewButton, navItems, rows, cta, tag };
}

function updateSky(art: DeskArtNodes, phase: SkyPhase): void {
  writeAttr(art.skyTop, "class", `sky-${phase}-top`);
  writeAttr(art.skyBottom, "class", `sky-${phase}-bottom`);
  writeAttr(art.sun, "display", phase === "night" ? "none" : null);
  writeAttr(art.nightGroup, "display", phase === "night" ? null : "none");
}

function updateDesk(art: DeskArtNodes, state: GameState): void {
  const phase = skyPhaseForDayTime(state.clock.dayTimeSec);
  updateSky(art, phase);
  const level = quantizeLevel(state.flow.meter, COFFEE_STEPS);
  const coffeeY = COFFEE_Y_EMPTY - (COFFEE_Y_EMPTY - COFFEE_Y_FULL) * level;
  writeAttr(art.coffee, "cy", coffeeY.toFixed(1));
  writeAttr(art.coffee, "display", level <= 0 ? "none" : null);
  writeAttr(art.steam, "display", level >= STEAM_MIN_LEVEL ? null : "none");
  const showSecondMug = phase === "night" || state.clock.act >= 2;
  writeAttr(art.extraMug, "display", showSecondMug ? null : "none");
}

function updatePreview(preview: PreviewNodes, state: GameState): void {
  const features = previewFeatures(state.sprint.shippedTicketIds.length);
  writeAttr(preview.button, "aria-label", features.ariaLabel);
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
  const art = buildDeskArt();
  const preview = buildPreview(callbacks.onPreviewClick);
  element.append(art.svg, preview.button);

  return {
    element,
    attachBannerZone(zone) {
      element.append(zone);
    },
    update(state) {
      updateDesk(art, state);
      updatePreview(preview, state);
    },
    destroy() {
      element.remove();
    },
  };
}
