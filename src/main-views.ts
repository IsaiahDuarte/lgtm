/**
 * View assembly and layout-tree mounting for the composition root (`src/main.ts`).
 * Builds the full-width single-row header, the 2-pane desktop shell (`.app` + `.side`),
 * career/help overlays, first-run hints, and the ordered frame-update list.
 */
import { createCareerSubsystem } from "./main-career";
import type { Clock } from "./platform/clock";
import type { StorageLike } from "./platform/storage";
import { createClickerDock } from "./render/clicker-dock";
import { createEndingCredits } from "./ui/ending-credits";
import { createEditorView } from "./render/editor-view";
import { createFxCanvas } from "./render/fx-canvas";
import { buildSourceSpan } from "./render/pipeline-code-lines";
import { createPipelineView } from "./render/pipeline-view";
import type { RenderContext } from "./render/view";
import type { DebugParams } from "./shell/debug-params";
import type { GameShell } from "./shell/game-loop";
import type { Announcer } from "./ui/announcer";
import { createAppNav } from "./ui/app-nav";
import { el } from "./ui/dom";
import { createHeaderView } from "./ui/header-view";
import { createHelpModal } from "./ui/help-modal";
import { createNoticeSlot } from "./ui/notice-slot";
import { createQuickBuy } from "./ui/quick-buy";
import { createSquawkPanel } from "./ui/squawk-panel";
import { createFirstRunHints } from "./ui/first-run-hints";
import { createUpgradesPanel } from "./ui/upgrades-panel";
import { createTakeoverHost } from "./ui/takeover-host";
import type { UiContext, UiView } from "./ui/view";

export interface AppRoots {
  readonly appEl: HTMLElement;
  readonly layoutEl: HTMLElement;
}

export interface AppViewsDeps {
  readonly shell: GameShell;
  readonly clock: Clock;
  readonly backing: StorageLike | null;
  readonly debugParams: DebugParams;
  readonly announcer: Announcer;
  readonly renderCtx: RenderContext;
  readonly uiCtx: UiContext;
  readonly roots: AppRoots;
  readonly onOpenSettings: () => void;
}

function createSidePanels(uiCtx: UiContext, roots: AppRoots) {
  const squawk = createSquawkPanel(uiCtx);
  const upgrades = createUpgradesPanel(uiCtx);
  const quickBuy = createQuickBuy(uiCtx.dispatch);
  const nav = createAppNav({
    layout: roots.layoutEl,
    workspace: roots.appEl,
    upgrades: upgrades.element,
    squawk: squawk.element,
    quickBuy: quickBuy.element,
    onSquawkShown: (channelId) => {
      if (channelId !== undefined) squawk.selectChannel(channelId);
      // No filters or "Mark all read": opening Squawk is reading it (the badge never counts chatter).
      uiCtx.dispatch({ type: "SquawkMarkAllRead" });
    },
  });
  return { squawk, upgrades, quickBuy, nav };
}

/** Editor-region event takeovers render code lines with the editor's own TS highlighter. */
function renderTakeoverCode(text: string): HTMLElement {
  return buildSourceSpan(text);
}

function createPlayfieldViews(renderCtx: RenderContext, uiCtx: UiContext, appEl: HTMLElement) {
  const takeover = createTakeoverHost(uiCtx, { app: appEl, renderCode: renderTakeoverCode });
  const dock = createClickerDock(renderCtx, {
    takeover: () => takeover.dock(),
    offer: () => takeover.offer(),
  });
  const pipeline = createPipelineView(renderCtx, {
    rateTarget: () => document.querySelector(".hdr .bal-rate"),
  });
  const editor = createEditorView(renderCtx, {
    ticketTrailing: pipeline.queuePill,
    conveyor: pipeline.element,
    takeover: takeover.element,
  });
  const fxCanvas = createFxCanvas(renderCtx, {
    shakeTarget: () => appEl,
    sparkAnchor: () => dock.anchor,
  });
  return { takeover, dock, pipeline, editor, fxCanvas, endingCredits: createEndingCredits(uiCtx) };
}

function createChromeViews(
  deps: AppViewsDeps,
  side: ReturnType<typeof createSidePanels>,
  playfield: ReturnType<typeof createPlayfieldViews>,
) {
  const notices = createNoticeSlot(deps.uiCtx, {
    onOpenChannel: (channelId) => {
      side.nav.openSquawk(channelId);
    },
    isTakeoverActive: () => playfield.takeover.dock() !== null,
  });
  const career = createCareerSubsystem({
    uiCtx: deps.uiCtx,
    shell: deps.shell,
    clock: deps.clock,
    backing: deps.backing,
    debugParams: deps.debugParams,
    announce: (text) => {
      deps.announcer.announce(text);
    },
    pushToast: (toast) => {
      notices.pushToast(toast);
    },
  });
  const helpModal = createHelpModal({});
  const hints = createFirstRunHints(deps.uiCtx, deps.roots.layoutEl);
  return { career, notices, helpModal, hints };
}

/** Instantiates all playfield, side-rail, header, career, help, and tutorial views. */
export function createAppViews(deps: AppViewsDeps) {
  const side = createSidePanels(deps.uiCtx, deps.roots);
  const playfield = createPlayfieldViews(deps.renderCtx, deps.uiCtx, deps.roots.appEl);
  const chrome = createChromeViews(deps, side, playfield);
  const header = createHeaderView({
    onOpenSettings: deps.onOpenSettings,
    onOpenTrophies: (opener) => {
      chrome.career.open(opener, "badges");
    },
    onOpenHelp: (opener) => {
      chrome.helpModal.open(opener);
    },
    onOpenUpgradeCategory: (category) => {
      side.upgrades.selectCategory(category);
      side.nav.show("upgrades");
    },
    hasUnreadTrophies: () => chrome.career.hasUnread(),
  });
  return { ...side, ...playfield, ...chrome, header };
}

export type AppViews = ReturnType<typeof createAppViews>;

/** Ordered frame views: career updates before the header unread dot; hints read final state last. */
export function collectFrameViews(views: AppViews, settingsModal: UiView): readonly UiView[] {
  return [
    views.career,
    views.header,
    views.takeover,
    views.notices,
    views.pipeline,
    views.editor,
    views.dock,
    views.squawk,
    views.upgrades,
    views.quickBuy,
    views.nav,
    views.fxCanvas,
    views.endingCredits,
    settingsModal,
    views.hints,
  ];
}

/** Mounts skip link, full-width `.layout > .hdr`, game `.app`, right `.side`, and phone bar. */
export function buildAppTree(roots: AppRoots, views: AppViews): void {
  const skipLink = el("a", "skip-link", "Skip to playfield");
  skipLink.href = "#main-playfield";
  roots.appEl.id = "main-playfield";
  roots.appEl.tabIndex = -1;
  const flowScrim = el("div", "flow-scrim");
  const incidentFrame = el("div", "incident-frame");
  flowScrim.setAttribute("aria-hidden", "true");
  incidentFrame.setAttribute("aria-hidden", "true");
  const thumb = el("section", "thumb");
  thumb.setAttribute("aria-label", "Actions");
  thumb.append(views.dock.element);
  roots.appEl.append(
    el("h1", "sr-only", "LGTM"),
    views.notices.element,
    views.hints.element,
    views.editor.element,
    thumb,
    flowScrim,
    incidentFrame,
    views.fxCanvas.element,
  );
  roots.layoutEl.append(skipLink, views.header.element, roots.appEl);
  roots.layoutEl.append(views.nav.element, views.nav.bottomNav);
}
