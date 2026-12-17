import "./ui/styles";
import type { UpgradeCategory } from "./core/domain-types";
import type { DomainEvent } from "./core/events";
import type { GameState } from "./core/state";
import {
  buildPaneWrapper,
  buildSettingsCallbacks,
  createNoticeLayer,
  createSoundDispatcher,
  surfaceBootNotices,
  syncDocumentPrefs,
  updateDebugPill,
} from "./main-chrome";
import { createAudioEngine } from "./platform/audio-engine";
import { createBrowserClock } from "./platform/clock";
import { createPlaytestLog } from "./platform/playtest-log";
import { createMemoryStorage, createStorageAdapter, type StorageLike } from "./platform/storage";
import { APP_TARGET, SHOULD_REGISTER_SW } from "./platform/target";
import { createDeskView } from "./render/desk-view";
import { createEditorView } from "./render/editor-view";
import { createFxCanvas } from "./render/fx-canvas";
import { createPipelineView } from "./render/pipeline-view";
import type { RenderContext } from "./render/view";
import { DEFAULT_DEBUG_PARAMS, parseDebugParams, type DebugParams } from "./shell/debug-params";
import { createGameShell, type GameShell } from "./shell/game-loop";
import { announceEvents, createAnnouncer, type Announcer } from "./ui/announcer";
import { prefersReducedMotion } from "./ui/document-prefs";
import { el, writeAttr, writeText } from "./ui/dom";
import { createEventToasts } from "./ui/event-toasts";
import { formatDollars, formatRatePerMin } from "./ui/format";
import { createHeaderView } from "./ui/header-view";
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
  announcer: Announcer,
  onToggleTab: (tab: ThumbTab) => void,
  onOpenSquawk: () => void,
  onOpenSettings: () => void,
) {
  const squawk = createSquawkPanel(uiCtx, { onOpenChannel: onOpenSquawk });
  const desk = createDeskView();
  desk.attachBannerZone(squawk.bannerElement);
  return {
    header: createHeaderView({
      onOpenSquawk: () => {
        onToggleTab("squawk");
      },
      onOpenSettings,
    }),
    desk,
    editor: createEditorView(renderCtx),
    pipeline: createPipelineView(renderCtx),
    thumbBar: createThumbBar(uiCtx, { onSelectTab: onToggleTab }),
    upgrades: createUpgradesPanel(uiCtx),
    squawk,
    fxCanvas: createFxCanvas(renderCtx, { shakeTarget: () => appEl }),
    eventToasts: createEventToasts(uiCtx),
    incidentModal: createIncidentModal(uiCtx, announcer),
  };
}

type AppViews = ReturnType<typeof createViews>;

function createFrameRenderer(
  shell: GameShell,
  layoutEl: HTMLElement,
  upgradesMeta: HTMLSpanElement | null,
  views: readonly UiView[],
  announcer: Announcer,
  debugPill: HTMLDivElement | null,
) {
  return (state: GameState, events: readonly DomainEvent[]): void => {
    const mode = resolveMode(state);
    writeAttr(document.documentElement, "data-mode", mode);
    writeAttr(layoutEl, "data-mode", mode);
    if (upgradesMeta) {
      const rate = formatRatePerMin(state.product.dollarsPerSec);
      writeText(upgradesMeta, `${formatDollars(state.currencies.dollars)} · ${rate}`);
    }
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

function wireSheets(views: AppViews) {
  let activeSheet: ThumbTab | null = null;
  const close = (): void => {
    setSheet(null);
  };
  const up = buildPaneWrapper("pane-upgrades", "Upgrades", views.upgrades.element, close, true);
  const sq = buildPaneWrapper("pane-squawk", "Squawk", views.squawk.element, close, false);
  const setSheet = (next: ThumbTab | null): void => {
    activeSheet = next;
    if (isUpgradeTab(next)) views.upgrades.selectCategory(next);
    if (next === "squawk") views.squawk.selectChannel(views.squawk.getActiveChannel());
    writeAttr(up.pane, "data-open", isUpgradeTab(next) ? "true" : null);
    writeAttr(sq.pane, "data-open", next === "squawk" ? "true" : null);
    views.thumbBar.setActiveTab(next);
  };
  const toggleSheet = (tab: ThumbTab): void => {
    setSheet(activeSheet === tab ? null : tab);
  };
  return { up, sq, setSheet, toggleSheet };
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
  appEl: HTMLElement,
  announcer: Announcer,
  openSettings: () => void,
) {
  const { renderCtx, uiCtx } = createContexts(shell);
  const views = createViews(
    renderCtx,
    uiCtx,
    appEl,
    announcer,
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
  const { uiCtx, views, sheets } = buildMountedViews(shell, appEl, announcer, openSettings);
  const notices = createNoticeLayer(debugParams.debugOverlay);
  const settingsModal = createSettingsModal(
    uiCtx,
    buildSettingsCallbacks(shell, storage, audio, () => {
      renderFrame(shell.getState(), []);
    }),
  );
  const allViews: readonly UiView[] = [...Object.values(views), settingsModal];
  const renderFrame = createFrameRenderer(
    shell,
    layoutEl,
    sheets.up.meta,
    allViews,
    announcer,
    notices.debugPill,
  );
  buildAppTree(appEl, layoutEl, views, sheets.up.pane, sheets.sq.pane);
  root.replaceChildren(
    layoutEl,
    notices.layer,
    views.incidentModal.element,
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
  mountIconSprite();
  const parsed = parseDebugParams(window.location.search, IS_DEV_BUILD);
  mountApp(root, parsed.ok ? parsed.value : { ...DEFAULT_DEBUG_PARAMS });
}

bootApp();
