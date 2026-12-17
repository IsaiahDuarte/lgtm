/**
 * View assembly and layout-tree mounting for the composition root (`src/main.ts`).
 * Builds the full-width top header, 3-pane desktop workbench (`.ops-rail` + `.app` + `.side`),
 * career/help/tutorial overlays, and ordered frame-update list.
 */
import { createCareerSubsystem } from "./main-career";
import type { Clock } from "./platform/clock";
import type { StorageLike } from "./platform/storage";
import { createClickerDock } from "./render/clicker-dock";
import { createDesktopOpsView } from "./render/desktop-ops";
import { createEditorView } from "./render/editor-view";
import { createFxCanvas } from "./render/fx-canvas";
import { createPipelineView } from "./render/pipeline-view";
import type { RenderContext } from "./render/view";
import type { DebugParams } from "./shell/debug-params";
import type { GameShell } from "./shell/game-loop";
import type { Announcer } from "./ui/announcer";
import { createAppNav } from "./ui/app-nav";
import { el } from "./ui/dom";
import { createHeaderView } from "./ui/header-view";
import { createHelpModal } from "./ui/help-modal";
import { createIncidentModal } from "./ui/incident-modal";
import { createNoticeSlot } from "./ui/notice-slot";
import { createQuickBuy } from "./ui/quick-buy";
import { createSquawkPanel } from "./ui/squawk-panel";
import { createTutorialCoach } from "./ui/tutorial-coach";
import { createUpgradesPanel } from "./ui/upgrades-panel";
import { createV1Overlay } from "./ui/v1-overlay";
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

function createSidePanels(renderCtx: RenderContext, uiCtx: UiContext, roots: AppRoots) {
  const squawk = createSquawkPanel(uiCtx);
  const upgrades = createUpgradesPanel(uiCtx);
  const quickBuy = createQuickBuy(uiCtx.dispatch);
  const desktopOps = createDesktopOpsView(renderCtx);
  const nav = createAppNav({
    layout: roots.layoutEl,
    workspace: roots.appEl,
    upgrades: upgrades.element,
    squawk: squawk.element,
    quickBuy: quickBuy.element,
    desktopOps: desktopOps.element,
    onSquawkShown: (channelId) => {
      if (channelId !== undefined) squawk.selectChannel(channelId);
    },
  });
  return { squawk, upgrades, quickBuy, desktopOps, nav };
}

function createPlayfieldViews(renderCtx: RenderContext, uiCtx: UiContext, appEl: HTMLElement) {
  const dock = createClickerDock(renderCtx);
  const pipeline = createPipelineView(renderCtx);
  const editor = createEditorView(renderCtx, {
    ticketTrailing: pipeline.queuePill,
    belowTicket: pipeline.element,
    scanningHunkId: dock.scanningHunkId,
  });
  const fxCanvas = createFxCanvas(renderCtx, {
    shakeTarget: () => appEl,
    sparkAnchor: () => dock.anchor,
  });
  return {
    dock,
    pipeline,
    editor,
    fxCanvas,
    incidentModal: createIncidentModal(uiCtx),
    v1Overlay: createV1Overlay(uiCtx),
  };
}

function createChromeViews(deps: AppViewsDeps, side: ReturnType<typeof createSidePanels>) {
  const notices = createNoticeSlot(deps.uiCtx, {
    onOpenChannel: (channelId) => {
      side.nav.openSquawk(channelId);
    },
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
  const tutorialCoach = createTutorialCoach(deps.uiCtx);
  const helpModal = createHelpModal({
    onReplayTutorial: () => {
      tutorialCoach.replay();
    },
  });
  return { career, notices, tutorialCoach, helpModal };
}

/** Instantiates all playfield, side-rail, header, career, help, and tutorial views. */
export function createAppViews(deps: AppViewsDeps) {
  const side = createSidePanels(deps.renderCtx, deps.uiCtx, deps.roots);
  const playfield = createPlayfieldViews(deps.renderCtx, deps.uiCtx, deps.roots.appEl);
  const chrome = createChromeViews(deps, side);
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

/** Ordered frame views: career updates before header unread dot; tutorial measures last. */
export function collectFrameViews(views: AppViews, settingsModal: UiView): readonly UiView[] {
  return [
    views.career,
    views.header,
    views.notices,
    views.pipeline,
    views.editor,
    views.dock,
    views.squawk,
    views.upgrades,
    views.quickBuy,
    views.desktopOps,
    views.nav,
    views.fxCanvas,
    views.incidentModal,
    views.v1Overlay,
    settingsModal,
    views.tutorialCoach,
  ];
}

/** Mounts skip link, full-width `.layout > .hdr`, center `.app`, optional left `.ops-rail`, right `.side`, and phone bar. */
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
    views.editor.element,
    thumb,
    flowScrim,
    incidentFrame,
    views.fxCanvas.element,
  );
  roots.layoutEl.append(skipLink, views.header.element, roots.appEl);
  if (views.nav.opsRail !== null) roots.layoutEl.append(views.nav.opsRail);
  roots.layoutEl.append(views.nav.element, views.nav.bottomNav);
}
