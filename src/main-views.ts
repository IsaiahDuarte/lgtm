/**
 * View assembly and layout-tree mounting for the composition root (`src/main.ts`).
 * Builds the full-width single-row header, the 2-pane desktop shell (`.app` + `.side`),
 * career/help overlays, first-run hints, global nav shortcuts, and the ordered frame-update list.
 */
import { createCareerSubsystem } from "./main-career";
import { wireAppNavShortcuts } from "./main-nav";
import { createV6Playfield, type V6Playfield, type V6ViewSoundAction } from "./main-v6-playfield";
import type { Clock } from "./platform/clock";
import type { StorageLike } from "./platform/storage";
import { createClickerDock } from "./render/clicker-dock";
import { createEditorView } from "./render/editor-view";
import { createFxCanvas } from "./render/fx-canvas";
import { applyLayoutBudget, layoutArbiter } from "./render/layout-arbiter";
import type { LayoutArbiterSignals } from "./render/layout-arbiter";
import { buildSourceSpan } from "./render/pipeline-code-lines";
import { createPipelineView } from "./render/pipeline-view";
import type { RenderContext } from "./render/view";
import type { DebugParams } from "./shell/debug-params";
import type { GameShell } from "./shell/game-loop";
import type { Announcer } from "./ui/announcer";
import { createAppNav } from "./ui/app-nav";
import { el } from "./ui/dom";
import { createEndingCredits } from "./ui/ending-credits";
import { createFirstRunHints } from "./ui/first-run-hints";
import { createHeaderView } from "./ui/header-view";
import { createHelpModal } from "./ui/help-modal";
import { createNoticeSlot } from "./ui/notice-slot";
import { createQuickBuy } from "./ui/quick-buy";
import type { SettingsModalView } from "./ui/settings-modal";
import { createSquawkPanel } from "./ui/squawk-panel";
import { createTakeoverHost } from "./ui/takeover-host";
import { createUpgradesPanel } from "./ui/upgrades-panel";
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
  readonly onOpenSettings: (
    opener?: HTMLElement | null,
    tab?: "display" | "sound" | "play" | "saves",
  ) => void;
  readonly playV6Action?: (name: V6ViewSoundAction) => void;
}

function createSidePanels(
  deps: AppViewsDeps,
  career: ReturnType<typeof createCareerSubsystem>,
  onCareerExpandedChange: (expanded: boolean) => void,
) {
  const { uiCtx, roots } = deps;
  const squawk = createSquawkPanel(uiCtx);
  const upgrades = createUpgradesPanel(uiCtx);
  const quickBuy = createQuickBuy(uiCtx.dispatch);
  const railQuickBuy = createQuickBuy(uiCtx.dispatch);
  const nav = createAppNav({
    layout: roots.layoutEl,
    workspace: roots.appEl,
    upgrades: upgrades.element,
    squawk: squawk.element,
    career: career.element,
    quickBuy: quickBuy.element,
    railQuickBuy: railQuickBuy.element,
    onCareerShown: () => {
      career.onShown();
    },
    onCareerHidden: () => {
      career.onHidden();
    },
    hasUnreadCareer: () => career.hasUnread(),
    onCareerExpandedChange,
    announce: (text) => {
      deps.announcer.announce(text);
    },
    onSquawkShown: (channelId) => {
      if (channelId !== undefined) squawk.selectChannel(channelId);
      uiCtx.dispatch({ type: "SquawkMarkAllRead" });
    },
  });
  return { squawk, upgrades, quickBuy, railQuickBuy, nav };
}

/** Editor-region event takeovers render code lines with the editor's own TS highlighter. */
function renderTakeoverCode(text: string): HTMLElement {
  return buildSourceSpan(text);
}

function createPlayfieldViews(
  renderCtx: RenderContext,
  uiCtx: UiContext,
  appEl: HTMLElement,
  v6: V6Playfield,
  onOpenModelsShop: () => void,
) {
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
    onOpenModelsShop,
    ...v6.editorSlots,
  });
  const fxCanvas = createFxCanvas(renderCtx, {
    shakeTarget: () => appEl,
    sparkAnchor: () => dock.anchor,
    locate: v6.locateFx,
  });
  const endingCredits = createEndingCredits(uiCtx);
  return { takeover, dock, pipeline, editor, fxCanvas, endingCredits, v6 };
}

function createChromeViews(
  deps: AppViewsDeps,
  playfield: ReturnType<typeof createPlayfieldViews>,
  onOpenSquawk: (channelId: Parameters<ReturnType<typeof createAppNav>["openSquawk"]>[0]) => void,
) {
  const notices = createNoticeSlot(deps.uiCtx, {
    onOpenChannel: onOpenSquawk,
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
  const helpModal = createHelpModal({
    bindShortcut: false,
    onOpenShortcutsSettings: (opener) => {
      deps.onOpenSettings(opener, "play");
    },
    canResetHints: () => deps.shell.getState().clock.act === 1,
    onResetHints: () => {
      deps.uiCtx.dispatch({ type: "ResetTutorial" });
    },
    announce: (text) => {
      deps.announcer.announce(text);
    },
  });
  const hints = createFirstRunHints(deps.uiCtx, deps.roots.layoutEl);
  return { career, notices, helpModal, hints };
}

function buildAppHeader(deps: AppViewsDeps, chrome: ReturnType<typeof createChromeViews>) {
  return createHeaderView({
    onOpenSettings: (o) => {
      deps.onOpenSettings(o);
    },
    onOpenCareer: (o) => {
      chrome.career.toggle(o);
    },
    hasUnreadTrophies: () => chrome.career.hasUnread(),
  });
}

function createArbiterView(
  roots: AppRoots,
  playfield: ReturnType<typeof createPlayfieldViews>,
  chrome: ReturnType<typeof createChromeViews>,
  v6: V6Playfield,
): UiView {
  const readSignals = (): LayoutArbiterSignals => ({
    isTakeoverActive: playfield.takeover.dock() !== null,
    isJackpotActive: playfield.pipeline.element.dataset["jackpot"] === "true",
    hasNotice: !chrome.notices.element.hidden,
    isSurgeSummaryActive:
      v6.overlays.surgeBand.dataset["phase"] === "summary" && !v6.overlays.surgeBand.hidden,
    hasTicker: !v6.overlays.ticker.hidden,
  });
  return {
    element: roots.appEl,
    update(state) {
      applyLayoutBudget(roots.appEl, roots.layoutEl, layoutArbiter(state, readSignals()));
    },
    destroy() {
      // Layout roots are owned by main.ts.
    },
  };
}

/** Instantiates all playfield, side-rail, header, career, help, shortcut, and tutorial views. */
export function createAppViews(deps: AppViewsDeps) {
  let openModelsShop: () => void = () => undefined;
  let setCareerExpanded: (expanded: boolean) => void = () => undefined;
  const v6 = createV6Playfield(deps.renderCtx, deps.uiCtx, deps.roots, deps.playV6Action);
  const playfield = createPlayfieldViews(deps.renderCtx, deps.uiCtx, deps.roots.appEl, v6, () => {
    openModelsShop();
  });
  const chrome = createChromeViews(deps, playfield, (id) => {
    side.nav.openSquawk(id);
  });
  const side = createSidePanels(deps, chrome.career, (expanded) => {
    setCareerExpanded(expanded);
  });
  chrome.career.bindNav(side.nav);
  openModelsShop = () => {
    side.upgrades.selectCategory("tools");
    side.nav.show("upgrades");
  };
  v6.link({ nav: side.nav, notices: chrome.notices }, playfield);
  const header = buildAppHeader(deps, chrome);
  setCareerExpanded = (expanded) => {
    header.setCareerExpanded(expanded);
  };
  const arbiter = createArbiterView(deps.roots, playfield, chrome, v6);
  const unbindShortcuts = wireAppNavShortcuts({
    nav: side.nav,
    appEl: deps.roots.appEl,
    helpModal: chrome.helpModal,
    openSettings: deps.onOpenSettings,
    careerBack: () => chrome.career.backOut(side.nav.isDesktop()),
    shell: deps.shell,
  });
  return { ...side, ...playfield, ...chrome, header, arbiter, unbindShortcuts };
}

export type AppViews = ReturnType<typeof createAppViews>;

/** Ordered frame views: career updates before the header unread dot; arbiter & hints run last. */
export function collectFrameViews(
  views: AppViews,
  settingsModal: SettingsModalView,
): readonly UiView[] {
  settingsModal.setHelpOpener((opener) => {
    views.helpModal.open(opener, "basics");
  });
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
    views.railQuickBuy,
    views.nav,
    views.fxCanvas,
    ...views.v6.views,
    views.endingCredits,
    settingsModal,
    views.arbiter,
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
  views.editor.element.append(views.fxCanvas.element);
  roots.appEl.append(
    views.hints.element,
    views.editor.element,
    views.notices.element,
    thumb,
    flowScrim,
    incidentFrame,
    ...views.v6.layers,
  );
  roots.layoutEl.append(skipLink, views.header.element, roots.appEl);
  roots.layoutEl.append(views.nav.element, views.nav.bottomNav);
}
