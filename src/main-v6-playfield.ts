/**
 * Wave 3A V6 playfield composition (spec §5.2-§5.3): builds the era stages (Foreman Feed, Org Map),
 * the Ops Strip, the Three-Era controller and the celebration layer, then asks Wave 3B for its
 * overlays (`createV6Overlays`) so the Squawk Ticker lands in `EditorSlots.ticker` and the org-map
 * conflict tile opens the takeover. `main-views.ts` slots the parts in and links the late callbacks
 * (Squawk routing, toasts, the editor and dock anchor) once the rest of the tree exists.
 */
import type { SquawkChannelId } from "./core/squawk-types";
import { createV6Overlays } from "./main-v6-overlays";
import type { V6Overlays } from "./main-v6-overlays";
import type { EditorSlots } from "./render/editor-view";
import { EraController } from "./render/era-controller";
import { createFxCelebrate } from "./render/fx-celebrate";
import type { FxOrigin } from "./render/fx-routing";
import { ForemanFeed } from "./render/foreman-feed";
import { OpsStrip } from "./render/ops-strip";
import { OrgMap } from "./render/org-map";
import type { RenderContext, RenderView } from "./render/view";
import type { ToastItem } from "./ui/event-toast-model";
import type { UiContext, UiView } from "./ui/view";

/** Roots the V6 playfield writes to: `.app` (era + mode stamps) and `.layout` (phone Back key). */
export interface V6PlayfieldRoots {
  readonly appEl: HTMLElement;
  readonly layoutEl: HTMLElement;
}

/** Chrome and nodes that only exist after the rest of the app tree is built. */
export interface V6PlayfieldLinks {
  /** Side nav: the ticker opens a Squawk channel through it. */
  readonly nav: { openSquawk(channelId: SquawkChannelId): void };
  /** Notice slot: V6 toasts queue through it. */
  readonly notices: { pushToast(toast: ToastItem): void };
}

/** The playfield views the celebration layer, era morph, and conflict tile draw against. */
export interface V6PlayfieldNodes {
  readonly editor: { readonly element: HTMLElement };
  readonly dock: { readonly anchor: HTMLElement };
  readonly takeover: { openConflict(): void };
}

export type V6ViewSoundAction = "benchmarkReveal" | "offlineSummary" | "finaleConverge";

export interface V6Playfield {
  readonly overlays: V6Overlays;
  readonly opsStrip: OpsStrip;
  readonly feed: ForemanFeed;
  readonly orgMap: OrgMap;
  readonly era: EraController;
  readonly celebrate: RenderView;
  /** Ops Strip, Squawk Ticker and the era stages for `createEditorView`. */
  readonly editorSlots: Pick<EditorSlots, "ops" | "ticker" | "stages">;
  /** Frame-update views (playfield first, then the 3B overlays). */
  readonly views: readonly UiView[];
  /** Layers mounted inside `.app` after the fx canvas. */
  readonly layers: readonly HTMLElement[];
  /** Burst origins for the fx canvas (the Prod station and the PR card). */
  readonly locateFx: (origin: FxOrigin) => Element | null;
  link(links: V6PlayfieldLinks, nodes: V6PlayfieldNodes): void;
}

const FX_ORIGIN_SELECTORS: Readonly<Partial<Record<FxOrigin, string>>> = {
  conveyor: ".conveyor .cv-station:last-child",
  prcard: ".pr-card",
};

function buildOverlays(
  uiCtx: UiContext,
  roots: V6PlayfieldRoots,
  currentLinks: () => V6PlayfieldLinks | null,
  currentNodes: () => V6PlayfieldNodes | null,
  playV6Action?: (name: V6ViewSoundAction) => void,
): V6Overlays {
  return createV6Overlays({
    uiCtx,
    appEl: roots.appEl,
    layoutEl: roots.layoutEl,
    onOpenChannel: (channelId) => {
      currentLinks()?.nav.openSquawk(channelId);
    },
    pushToast: (toast) => {
      currentLinks()?.notices.pushToast(toast);
    },
    playAction: (name) => {
      playV6Action?.(name);
    },
    openConflict: () => {
      currentNodes()?.takeover.openConflict();
    },
  });
}

function fxLocator(appEl: HTMLElement): (origin: FxOrigin) => Element | null {
  return (origin) => {
    const selector = FX_ORIGIN_SELECTORS[origin];
    return selector === undefined ? null : appEl.querySelector(selector);
  };
}

function buildEraController(
  renderCtx: RenderContext,
  app: HTMLElement,
  editor: () => HTMLElement | null,
  playV6Action?: (name: V6ViewSoundAction) => void,
): EraController {
  return new EraController(renderCtx, {
    app,
    editor,
    onConverge: () => {
      playV6Action?.("finaleConverge");
    },
  });
}

function buildPlayfieldViews(
  renderCtx: RenderContext,
  roots: V6PlayfieldRoots,
  overlays: V6Overlays,
  getNodes: () => V6PlayfieldNodes | null,
  playV6Action?: (name: V6ViewSoundAction) => void,
) {
  const opsStrip = new OpsStrip(
    renderCtx.dispatch,
    roots.appEl,
    () => renderCtx.prefs().reducedMotion,
  );
  const feed = new ForemanFeed(renderCtx);
  const orgMap = new OrgMap(renderCtx, {
    onOpenConflict: overlays.openConflict,
    onOpenSeat: (seatId, opener) => {
      overlays.openSeatSheet(seatId, opener);
    },
    onOpenPlaybooks: (opener) => {
      overlays.openPlaybooksSheet(opener);
    },
    onOpenOkr: (opener) => {
      overlays.openOkrModal(opener);
    },
  });
  const editor = (): HTMLElement | null => getNodes()?.editor.element ?? null;
  const era = buildEraController(renderCtx, roots.appEl, editor, playV6Action);
  const celebrate = createFxCelebrate(renderCtx, {
    anchor: () => getNodes()?.dock.anchor ?? null,
    editor,
  });
  return { opsStrip, feed, orgMap, era, celebrate };
}

/** Creates the V6 playfield parts; call `link` once the editor, dock, nav and notices exist. */
export function createV6Playfield(
  renderCtx: RenderContext,
  uiCtx: UiContext,
  roots: V6PlayfieldRoots,
  playV6Action?: (name: V6ViewSoundAction) => void,
): V6Playfield {
  let links: V6PlayfieldLinks | null = null;
  let nodes: V6PlayfieldNodes | null = null;
  const overlays = buildOverlays(
    uiCtx,
    roots,
    () => links,
    () => nodes,
    playV6Action,
  );
  const parts = buildPlayfieldViews(renderCtx, roots, overlays, () => nodes, playV6Action);
  const { opsStrip, feed, orgMap, era, celebrate } = parts;
  return {
    overlays,
    ...parts,
    editorSlots: {
      ops: opsStrip.element,
      ticker: overlays.ticker,
      stages: [feed.element, orgMap.element],
    },
    views: [era, opsStrip, feed, orgMap, celebrate, ...overlays.views],
    layers: [celebrate.element, era.element],
    locateFx: fxLocator(roots.appEl),
    link: (nextLinks, nextNodes) => {
      links = nextLinks;
      nodes = nextNodes;
    },
  };
}
