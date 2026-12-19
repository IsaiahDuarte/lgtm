import "./ui/styles";
import type { DomainEvent } from "./core/events";
import type { GameState } from "./core/state";
import {
  buildSettingsCallbacks,
  createNoticeLayer,
  surfaceBootNotices,
  updateDebugPill,
} from "./main-chrome";
import { createMusicStateDriver, type MusicStateDriver } from "./main-music";
import { syncDocumentPrefs } from "./main-prefs";
import { createSoundDispatcher } from "./main-sound";
import { createV6CuePlayer } from "./main-sound-v6";
import { buildAppTree, collectFrameViews, createAppViews } from "./main-views";
import type { AppRoots, AppViews } from "./main-views";
import { createAudioEngine } from "./platform/audio-engine";
import { createMusicEngine } from "./platform/audio-music";
import { createBrowserClock } from "./platform/clock";
import { createHaptics } from "./platform/haptics";
import { createPlaytestLog } from "./platform/playtest-log";
import { createMemoryStorage, createStorageAdapter, type StorageLike } from "./platform/storage";
import { APP_TARGET, SHOULD_REGISTER_SW } from "./platform/target";
import type { RenderContext } from "./render/view";
import { DEFAULT_DEBUG_PARAMS, parseDebugParams, type DebugParams } from "./shell/debug-params";
import { createGameShell, type GameShell } from "./shell/game-loop";
import { announceEvents, createAnnouncer, type Announcer } from "./ui/announcer";
import { prefersReducedMotion } from "./ui/document-prefs";
import { el, writeAttr } from "./ui/dom";
import { mountIconSprite } from "./ui/icon-sprite";
import { createSettingsModal, type SettingsTabId } from "./ui/settings-modal";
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
  const haptics = createHaptics();
  const v6Sound = createV6CuePlayer(audio, { haptics });
  const initialPrefs = storage.readPreferences();
  const music = createMusicEngine({
    volume: initialPrefs.musicVolume,
    track: initialPrefs.musicTrack,
  });
  const musicDriver = createMusicStateDriver(music);
  const shell = createGameShell({
    clock,
    storage,
    haptics,
    audioEngine: audio,
    playtestLog,
    soundDispatcher: createSoundDispatcher(audio, { v6: v6Sound, haptics }),
    debugParams,
    appTarget: APP_TARGET,
    autoStart: false,
  });
  const playV6Action = (name: "benchmarkReveal" | "offlineSummary" | "finaleConverge"): void => {
    v6Sound.playV6Action(name);
  };
  return { shell, storage, audio, music, musicDriver, clock, backing, playV6Action };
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
    renderCtx: {
      dispatch,
      prefs: () => ({
        reducedMotion: reduced(),
        uncensoredChat: shell.getPreferences().uncensoredChat,
      }),
    },
    uiCtx: {
      dispatch,
      prefs: () => ({
        reducedMotion: reduced(),
        uncensoredChat: shell.getPreferences().uncensoredChat,
      }),
    },
  };
}

function buildRootContainers(): AppRoots {
  const appEl = el("main", "app");
  appEl.setAttribute("aria-label", "LGTM playfield");
  const layoutEl = el("div", "layout");
  layoutEl.setAttribute("data-app-target", APP_TARGET);
  return { appEl, layoutEl };
}

function createFrameRenderer(
  shell: GameShell,
  layoutEl: HTMLElement,
  views: readonly UiView[],
  announcer: Announcer,
  musicDriver: MusicStateDriver,
  debugPill: HTMLDivElement | null,
) {
  return (state: GameState, events: readonly DomainEvent[]): void => {
    const mode = resolveMode(state);
    writeAttr(document.documentElement, "data-mode", mode);
    writeAttr(layoutEl, "data-mode", mode);
    for (const view of views) view.update(state, events);
    musicDriver(state);
    announceEvents(announcer, state, events);
    updateDebugPill(debugPill, shell);
  };
}

function mountRootChildren(
  root: HTMLElement,
  layoutEl: HTMLElement,
  noticeLayer: HTMLElement,
  views: AppViews,
  settingsEl: HTMLElement,
  announcerEl: HTMLElement,
): void {
  root.replaceChildren(
    layoutEl,
    noticeLayer,
    views.pipeline.sheet,
    views.endingCredits.element,
    views.helpModal.element,
    settingsEl,
    announcerEl,
  );
}

function buildSettings(
  runtime: ReturnType<typeof createRuntime>,
  uiCtx: UiContext,
  views: AppViews,
  announcer: Announcer,
  rerender: () => void,
) {
  return createSettingsModal(
    uiCtx,
    buildSettingsCallbacks(runtime.shell, runtime.storage, runtime.audio, runtime.music, rerender, {
      onOpenShortcuts: (opener) => {
        views.helpModal.open(opener, "keys");
      },
      onAnnounce: (text) => {
        announcer.announce(text);
      },
    }),
  );
}

function buildMountedViews(
  runtime: ReturnType<typeof createRuntime>,
  debugParams: DebugParams,
  announcer: Announcer,
  roots: AppRoots,
  onOpenSettings: (
    opener?: HTMLElement | null,
    tab?: "display" | "sound" | "play" | "saves",
  ) => void,
) {
  const { renderCtx, uiCtx } = createContexts(runtime.shell);
  const views = createAppViews({
    shell: runtime.shell,
    clock: runtime.clock,
    backing: runtime.backing,
    debugParams,
    announcer,
    renderCtx,
    uiCtx,
    roots,
    onOpenSettings,
    playV6Action: runtime.playV6Action,
  });
  return { uiCtx, views };
}

function bindMusicUnlock(music: ReturnType<typeof createMusicEngine>): void {
  const unlock = (): void => {
    music.unlock();
  };
  window.addEventListener("pointerdown", unlock, { once: true, passive: true });
  window.addEventListener("keydown", unlock, { once: true, passive: true });
}

function bindKeyboardEvidence(): void {
  window.addEventListener(
    "keydown",
    () => {
      if (document.documentElement.dataset["kbd"] !== "1") {
        document.documentElement.dataset["kbd"] = "1";
      }
    },
    { passive: true },
  );
  window.addEventListener(
    "pointerdown",
    (event) => {
      if (event.pointerType === "touch") delete document.documentElement.dataset["kbd"];
    },
    { passive: true },
  );
}

function startMountedApp(
  shell: GameShell,
  views: AppViews,
  notices: ReturnType<typeof createNoticeLayer>,
  announcer: Announcer,
  openSettings: (opener?: HTMLElement | null, tab?: SettingsTabId) => void,
  renderFrame: (state: GameState, events: readonly DomainEvent[]) => void,
): void {
  const bootTargets = {
    stack: notices.stack,
    slot: views.notices,
    showOfflineSummary: (
      summary: Parameters<AppViews["v6"]["overlays"]["showOfflineSummary"]>[0],
    ) => views.v6.overlays.showOfflineSummary(summary),
  };
  surfaceBootNotices(shell, bootTargets, announcer, openSettings);
  shell.subscribe(renderFrame);
  renderFrame(shell.getState(), []);
  views.career.start();
  shell.start();
}

function mountApp(root: HTMLElement, debugParams: DebugParams): void {
  const runtime = createRuntime(debugParams);
  const { shell } = runtime;
  syncDocumentPrefs(shell.getPreferences());
  const announcer = createAnnouncer();
  const roots = buildRootContainers();
  const notices = createNoticeLayer(debugParams.debugOverlay);
  const openSettings = (opener?: HTMLElement | null, tab?: SettingsTabId): void => {
    const active = opener ?? document.activeElement;
    settingsModal.open(active instanceof HTMLElement ? active : null, tab);
  };
  const { uiCtx, views } = buildMountedViews(runtime, debugParams, announcer, roots, openSettings);
  const settingsModal = buildSettings(runtime, uiCtx, views, announcer, () => {
    renderFrame(shell.getState(), []);
  });
  const allViews = collectFrameViews(views, settingsModal);
  const renderFrame = createFrameRenderer(
    shell,
    roots.layoutEl,
    allViews,
    announcer,
    runtime.musicDriver,
    notices.debugPill,
  );
  bindMusicUnlock(runtime.music);
  bindKeyboardEvidence();
  buildAppTree(roots, views);
  mountRootChildren(
    root,
    roots.layoutEl,
    notices.layer,
    views,
    settingsModal.element,
    announcer.element,
  );
  startMountedApp(shell, views, notices, announcer, openSettings, renderFrame);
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
