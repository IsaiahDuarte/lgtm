import "./ui/styles";
import type { DomainEvent } from "./core/events";
import type { GameState } from "./core/state";
import {
  buildSettingsCallbacks,
  createNoticeLayer,
  surfaceBootNotices,
  syncDocumentPrefs,
  updateDebugPill,
} from "./main-chrome";
import { createAudioEngine } from "./platform/audio-engine";
import { createBrowserClock } from "./platform/clock";
import { createPlaytestLog } from "./platform/playtest-log";
import { createMemoryStorage, createStorageAdapter, type StorageLike } from "./platform/storage";
import { APP_TARGET, SHOULD_REGISTER_SW } from "./platform/target";
import { createClickerDock } from "./render/clicker-dock";
import { createEditorView } from "./render/editor-view";
import { createFxCanvas } from "./render/fx-canvas";
import { createPipelineView } from "./render/pipeline-view";
import type { RenderContext } from "./render/view";
import { DEFAULT_DEBUG_PARAMS, parseDebugParams, type DebugParams } from "./shell/debug-params";
import { createGameShell, type GameShell } from "./shell/game-loop";
import { announceEvents, createAnnouncer, type Announcer } from "./ui/announcer";
import { createAppNav } from "./ui/app-nav";
import { prefersReducedMotion } from "./ui/document-prefs";
import { el, writeAttr } from "./ui/dom";
import { createHeaderView } from "./ui/header-view";
import { createNoticeSlot } from "./ui/notice-slot";
import { createQuickBuy } from "./ui/quick-buy";
import { createV1Overlay } from "./ui/v1-overlay";
import { createSoundDispatcher } from "./main-sound";
import { mountIconSprite } from "./ui/icon-sprite";
import { createIncidentModal } from "./ui/incident-modal";
import { createSettingsModal } from "./ui/settings-modal";
import { createSquawkPanel } from "./ui/squawk-panel";
import { createUpgradesPanel } from "./ui/upgrades-panel";
import type { UiContext, UiView } from "./ui/view";

const IS_DEV_BUILD = APP_TARGET === "web" && !SHOULD_REGISTER_SW;

function resolveMode(state: GameState): string | null {
  if (state.events.activeEvent?.kind === "incident") return "incident";
  return state.flow.activeRemainingSec > 0 ? "flow" : null;
}

function readBrowserStorage(): StorageLike | null {
  try {
    return "localStorage" in window ? window.localStorage : null;
  } catch {
    return null;
  }
}

function createRuntime(debugParams: DebugParams) {
  const clock = createBrowserClock();
  const isDevJump = debugParams.seed !== null || debugParams.startAct !== null;
  const backing = isDevJump ? createMemoryStorage() : readBrowserStorage();
  const storage = createStorageAdapter({ storage: backing, nowMs: () => clock.nowMs() });
  const playtestLog = createPlaytestLog({ storage: backing });
  const audio = createAudioEngine();
  const shell = createGameShell({
    clock,
    storage,
    audioEngine: audio,
    playtestLog,
    soundDispatcher: createSoundDispatcher(audio),
    debugParams,
    appTarget: APP_TARGET,
    autoStart: false,
  });
  return { shell, storage, audio };
}

function createContexts(shell: GameShell): {
  readonly renderCtx: RenderContext;
  readonly uiCtx: UiContext;
} {
  const dispatch = (command: Parameters<GameShell["dispatch"]>[0]): void => {
    shell.dispatch(command);
  };
  const reduced = (): boolean => shell.getPreferences().reducedMotion || prefersReducedMotion();
  return {
    renderCtx: { dispatch, prefs: () => ({ reducedMotion: reduced() }) },
    uiCtx: {
      dispatch,
      prefs: () => ({
        reducedMotion: reduced(),
        uncensoredChat: shell.getPreferences().uncensoredChat,
      }),
    },
  };
}

interface Roots {
  readonly appEl: HTMLElement;
  readonly layoutEl: HTMLElement;
}

function createSidePanels(uiCtx: UiContext, roots: Roots) {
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
      squawk.selectChannel(channelId ?? squawk.getActiveChannel());
    },
  });
  return { squawk, upgrades, quickBuy, nav };
}

function createViews(
  renderCtx: RenderContext,
  uiCtx: UiContext,
  roots: Roots,
  onOpenSettings: () => void,
) {
  const side = createSidePanels(uiCtx, roots);
  const v1Overlay = createV1Overlay(uiCtx);
  const dock = createClickerDock(renderCtx);
  const pipeline = createPipelineView(renderCtx);
  const onOpenTrophies = (opener: HTMLElement): void => {
    v1Overlay.openTrophies(opener);
  };
  return {
    header: createHeaderView({ onOpenSettings, onOpenTrophies }),
    notices: createNoticeSlot(uiCtx, {
      onOpenChannel: (channelId) => {
        side.nav.openSquawk(channelId);
      },
    }),
    pipeline,
    editor: createEditorView(renderCtx, {
      ticketTrailing: pipeline.queuePill,
      belowTicket: pipeline.element,
      scanningHunkId: dock.scanningHunkId,
    }),
    dock,
    ...side,
    fxCanvas: createFxCanvas(renderCtx, {
      shakeTarget: () => roots.appEl,
      sparkAnchor: () => dock.anchor,
    }),
    incidentModal: createIncidentModal(uiCtx),
    v1Overlay,
  };
}

type AppViews = ReturnType<typeof createViews>;

function createFrameRenderer(
  shell: GameShell,
  layoutEl: HTMLElement,
  views: readonly UiView[],
  announcer: Announcer,
  debugPill: HTMLDivElement | null,
) {
  return (state: GameState, events: readonly DomainEvent[]): void => {
    const mode = resolveMode(state);
    writeAttr(document.documentElement, "data-mode", mode);
    writeAttr(layoutEl, "data-mode", mode);
    for (const view of views) view.update(state, events);
    announceEvents(announcer, state, events);
    updateDebugPill(debugPill, shell);
  };
}

/** Phone: header · notice slot · editor (ticket + PR strip + code) · dock, then the bottom nav. */
function buildAppTree(appEl: HTMLElement, layoutEl: HTMLElement, views: AppViews): void {
  const flowScrim = el("div", "flow-scrim");
  const incidentFrame = el("div", "incident-frame");
  flowScrim.setAttribute("aria-hidden", "true");
  incidentFrame.setAttribute("aria-hidden", "true");
  const thumb = el("section", "thumb");
  thumb.setAttribute("aria-label", "Actions");
  thumb.append(views.dock.element);
  appEl.append(
    el("h1", "sr-only", "LGTM"),
    views.header.element,
    views.notices.element,
    views.editor.element,
    thumb,
    flowScrim,
    incidentFrame,
    views.fxCanvas.element,
  );
  layoutEl.append(appEl, views.nav.element, views.nav.bottomNav);
}

function buildRootContainers() {
  const appEl = el("main", "app");
  appEl.setAttribute("aria-label", "LGTM playfield");
  const layoutEl = el("div", "layout");
  layoutEl.setAttribute("data-app-target", APP_TARGET);
  return { appEl, layoutEl };
}

function buildMountedViews(
  shell: GameShell,
  roots: ReturnType<typeof buildRootContainers>,
  openSettings: () => void,
) {
  const { renderCtx, uiCtx } = createContexts(shell);
  const views = createViews(renderCtx, uiCtx, roots, openSettings);
  return { uiCtx, views };
}

function mountApp(root: HTMLElement, debugParams: DebugParams): void {
  const { shell, storage, audio } = createRuntime(debugParams);
  syncDocumentPrefs(shell.getPreferences());
  const announcer = createAnnouncer();
  const roots = buildRootContainers();
  const { appEl, layoutEl } = roots;
  const openSettings = (): void => {
    const active = document.activeElement;
    settingsModal.open(active instanceof HTMLElement ? active : null);
  };
  const { uiCtx, views } = buildMountedViews(shell, roots, openSettings);
  const notices = createNoticeLayer(debugParams.debugOverlay);
  const settingsModal = createSettingsModal(
    uiCtx,
    buildSettingsCallbacks(shell, storage, audio, () => {
      renderFrame(shell.getState(), []);
    }),
  );
  const allViews: readonly UiView[] = [...Object.values(views), settingsModal];
  const renderFrame = createFrameRenderer(shell, layoutEl, allViews, announcer, notices.debugPill);
  buildAppTree(appEl, layoutEl, views);
  root.replaceChildren(
    layoutEl,
    notices.layer,
    views.pipeline.sheet,
    views.incidentModal.element,
    views.v1Overlay.element,
    settingsModal.element,
    announcer.element,
  );
  surfaceBootNotices(shell, { stack: notices.stack, slot: views.notices }, announcer, openSettings);
  shell.subscribe(renderFrame);
  renderFrame(shell.getState(), []);
  shell.start();
}

/** Composition root wiring core, shell, platform adapters, virtualized renderers, and UI chrome. */
export function bootApp(): void {
  if (SHOULD_REGISTER_SW && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      void navigator.serviceWorker.register("./sw.js").catch(() => undefined);
    });
  }
  const root = document.getElementById("app");
  if (!root) return;
  void mountIconSprite();
  const parsed = parseDebugParams(window.location.search, IS_DEV_BUILD);
  mountApp(root, parsed.ok ? parsed.value : { ...DEFAULT_DEBUG_PARAMS });
}

bootApp();
