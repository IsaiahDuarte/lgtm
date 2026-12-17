import "./ui/styles";
import type { UpgradeCategory } from "./core/domain-types";
import type { DomainEvent } from "./core/events";
import type { GameState } from "./core/state";
import {
  buildPaneWrapper,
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
import { createDeskView } from "./render/desk-view";
import { createEditorView } from "./render/editor-view";
import { createFxCanvas } from "./render/fx-canvas";
import { createPipelineView } from "./render/pipeline-view";
import type { RenderContext } from "./render/view";
import { DEFAULT_DEBUG_PARAMS, parseDebugParams, type DebugParams } from "./shell/debug-params";
import { createGameShell, type GameShell } from "./shell/game-loop";
import { announceEvents, createAnnouncer, type Announcer } from "./ui/announcer";
import { prefersReducedMotion } from "./ui/document-prefs";
import { el, writeAttr } from "./ui/dom";
import { createEventToasts } from "./ui/event-toasts";
import { createHeaderView } from "./ui/header-view";
import { createV1Overlay } from "./ui/v1-overlay";
import { createSoundDispatcher } from "./main-sound";
import { mountIconSprite } from "./ui/icon-sprite";
import { createIncidentModal } from "./ui/incident-modal";
import { createSettingsModal } from "./ui/settings-modal";
import { createSquawkPanel } from "./ui/squawk-panel";
import { createThumbBar, type ThumbTab } from "./ui/thumb-bar";
import { createUpgradesPanel } from "./ui/upgrades-panel";
import type { UiContext, UiView } from "./ui/view";

const IS_DEV_BUILD = APP_TARGET === "web" && !SHOULD_REGISTER_SW;

function isUpgradeTab(tab: ThumbTab | null): tab is UpgradeCategory {
  return tab === "tools" || tab === "skills" || tab === "practices";
}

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

function createViews(
  renderCtx: RenderContext,
  uiCtx: UiContext,
  appEl: HTMLElement,
  onToggleTab: (tab: ThumbTab) => void,
  onOpenSquawk: () => void,
  onOpenSettings: () => void,
) {
  const squawk = createSquawkPanel(uiCtx, { onOpenChannel: onOpenSquawk });
  const desk = createDeskView();
  desk.attachBannerZone(squawk.bannerElement);
  const v1Overlay = createV1Overlay(uiCtx);
  const dock = createClickerDock(renderCtx);
  const onOpenTrophies = (opener: HTMLElement): void => {
    v1Overlay.openTrophies(opener);
  };
  return {
    header: createHeaderView({ onOpenSettings, onOpenTrophies }),
    desk,
    editor: createEditorView(renderCtx),
    pipeline: createPipelineView(renderCtx),
    dock,
    thumbBar: createThumbBar(uiCtx, { onSelectTab: onToggleTab }, dock.element),
    upgrades: createUpgradesPanel(uiCtx),
    squawk,
    fxCanvas: createFxCanvas(renderCtx, {
      shakeTarget: () => appEl,
      sparkAnchor: () => dock.anchor,
    }),
    eventToasts: createEventToasts(uiCtx),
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

function buildAppTree(
  appEl: HTMLElement,
  layoutEl: HTMLElement,
  views: AppViews,
  upgradesPane: HTMLElement,
  squawkPane: HTMLElement,
): void {
  const flowScrim = el("div", "flow-scrim");
  const incidentFrame = el("div", "incident-frame");
  flowScrim.setAttribute("aria-hidden", "true");
  incidentFrame.setAttribute("aria-hidden", "true");
  appEl.append(
    el("h1", "sr-only", "LGTM"),
    views.header.element,
    views.desk.element,
    views.editor.element,
    views.pipeline.element,
    views.thumbBar.element,
    flowScrim,
    incidentFrame,
    views.fxCanvas.element,
    views.eventToasts.element,
  );
  layoutEl.append(appEl, upgradesPane, squawkPane);
}

function focusIfConnected(target: HTMLElement | null): void {
  if (target?.isConnected) target.focus();
}

/** Mobile bottom sheets: one open at a time, Escape closes, focus returns to whatever opened it. */
function wireSheets(views: AppViews) {
  let activeSheet: ThumbTab | null = null;
  let opener: HTMLElement | null = null;
  const close = (): void => {
    setSheet(null);
  };
  const up = buildPaneWrapper("pane-upgrades", "Upgrades", views.upgrades.element, close);
  const sq = buildPaneWrapper("pane-squawk", "Squawk", views.squawk.element, close);
  const setSheet = (next: ThumbTab | null): void => {
    const wasOpen = activeSheet !== null;
    if (!wasOpen && next !== null) {
      const active = document.activeElement;
      opener = active instanceof HTMLElement ? active : null;
    }
    activeSheet = next;
    if (isUpgradeTab(next)) views.upgrades.selectCategory(next);
    if (next === "squawk") views.squawk.selectChannel(views.squawk.getActiveChannel());
    writeAttr(up.pane, "data-open", isUpgradeTab(next) ? "true" : null);
    writeAttr(sq.pane, "data-open", next === "squawk" ? "true" : null);
    views.thumbBar.setActiveTab(next);
    if (next === null && wasOpen) focusIfConnected(opener);
  };
  const toggleSheet = (tab: ThumbTab): void => {
    setSheet(activeSheet === tab ? null : tab);
  };
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || activeSheet === null) return;
    if (document.querySelector("dialog[open]")) return;
    event.preventDefault();
    close();
  });
  return { up, sq, setSheet, toggleSheet };
}

function buildRootContainers() {
  const appEl = el("main", "app");
  appEl.setAttribute("aria-label", "LGTM playfield");
  const layoutEl = el("div", "layout");
  layoutEl.setAttribute("data-app-target", APP_TARGET);
  return { appEl, layoutEl };
}

function buildMountedViews(shell: GameShell, appEl: HTMLElement, openSettings: () => void) {
  const { renderCtx, uiCtx } = createContexts(shell);
  const views = createViews(
    renderCtx,
    uiCtx,
    appEl,
    (tab) => {
      sheets.toggleSheet(tab);
    },
    () => {
      sheets.setSheet("squawk");
    },
    openSettings,
  );
  const sheets = wireSheets(views);
  return { uiCtx, views, sheets };
}

function mountApp(root: HTMLElement, debugParams: DebugParams): void {
  const { shell, storage, audio } = createRuntime(debugParams);
  syncDocumentPrefs(shell.getPreferences());
  const announcer = createAnnouncer();
  const { appEl, layoutEl } = buildRootContainers();
  const openSettings = (): void => {
    const active = document.activeElement;
    settingsModal.open(active instanceof HTMLElement ? active : null);
  };
  const { uiCtx, views, sheets } = buildMountedViews(shell, appEl, openSettings);
  const notices = createNoticeLayer(debugParams.debugOverlay);
  const settingsModal = createSettingsModal(
    uiCtx,
    buildSettingsCallbacks(shell, storage, audio, () => {
      renderFrame(shell.getState(), []);
    }),
  );
  const allViews: readonly UiView[] = [...Object.values(views), settingsModal];
  const renderFrame = createFrameRenderer(shell, layoutEl, allViews, announcer, notices.debugPill);
  buildAppTree(appEl, layoutEl, views, sheets.up.pane, sheets.sq.pane);
  root.replaceChildren(
    layoutEl,
    notices.layer,
    views.incidentModal.element,
    views.v1Overlay.element,
    settingsModal.element,
    announcer.element,
  );
  surfaceBootNotices(shell, notices.stack, announcer, openSettings);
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
