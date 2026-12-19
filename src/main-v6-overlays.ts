/**
 * Cross-wave integration contract (§5.3) between Wave 3A (`main-v6-playfield.ts`)
 * and Wave 3B (`main-v6-overlays.ts`): wires Golden Pin, Squawk Ticker, Surge Band,
 * V6 celebration toasts, Benchmark-Chart Parody Modal, Offline Agent Summary Dialog,
 * and V9 sheets/modals (Seat Assignment, Routing Playbooks, Postmortem Draft, OKR, Skim fallback).
 */
import { selectAct1AutomationView } from "./core/selectors/v9-selectors";
import type { SquawkChannelId } from "./core/squawk-types";
import type { GameState } from "./core/state";
import type { OfflineCatchUpSummary } from "./shell/offline";
import { createBenchmarkModal } from "./ui/benchmark-modal";
import type { ToastItem } from "./ui/event-toast-model";
import { createGoldenPin } from "./ui/golden-pin";
import { createOfflineSummary } from "./ui/offline-summary";
import { createSquawkTicker } from "./ui/squawk-ticker";
import { createSurgeBand } from "./ui/surge-band";
import { v6ToastsForEvents } from "./ui/v6-toasts";
import { createOkrModal } from "./ui/v9-okr-modal";
import { createPlaybooksSheet } from "./ui/v9-playbooks-sheet";
import { createPostmortemModal } from "./ui/v9-postmortem-modal";
import { createReviewQueueSkimView } from "./ui/v9-review-skim";
import { createSeatSheet } from "./ui/v9-seats-sheet";
import { registerV9OverlayHandlers } from "./ui/v9-sheet-bus";
import type { UiContext, UiView } from "./ui/view";

export interface V6OverlayDeps {
  readonly uiCtx: UiContext;
  readonly appEl: HTMLElement;
  readonly layoutEl: HTMLElement;
  readonly onOpenChannel: (channelId: SquawkChannelId) => void;
  readonly pushToast: (toast: ToastItem) => void;
  readonly playAction: (name: "benchmarkReveal" | "offlineSummary") => void;
  readonly openConflict?: () => void;
}

export interface V6Overlays {
  readonly ticker: HTMLElement;
  readonly surgeBand: HTMLElement;
  readonly views: readonly UiView[];
  readonly openConflict: () => void;
  showOfflineSummary(summary: OfflineCatchUpSummary): boolean;
  openSeatSheet(seatId: string, opener?: HTMLElement | null): void;
  openPlaybooksSheet(opener?: HTMLElement | null): void;
  openOkrModal(opener?: HTMLElement | null): void;
}

function shouldSuppressInfoToast(state: GameState): boolean {
  return (
    state.squawk.pendingDmDecision !== null || state.events.activeEvent?.kind === "golden_prompt"
  );
}

function createV6ToastBridge(
  pushToast: (toast: ToastItem) => void,
  offlineElement: HTMLElement,
  onState: (state: GameState) => void,
  onDestroy: () => void,
): UiView {
  return {
    element: offlineElement,
    update(state, events) {
      onState(state);
      if (shouldSuppressInfoToast(state)) return;
      for (const toast of v6ToastsForEvents(events, state)) pushToast(toast);
    },
    destroy() {
      onDestroy();
    },
  };
}

function createCoreOverlays(deps: V6OverlayDeps, isTakeoverActive: () => boolean) {
  const goldenPin = createGoldenPin(deps.uiCtx);
  const squawkTicker = createSquawkTicker(deps.uiCtx, deps.onOpenChannel);
  const surgeBand = createSurgeBand(deps.uiCtx, { isTakeoverActive });
  const benchmarkModal = createBenchmarkModal({
    isBlocked: isTakeoverActive,
    onShown: () => {
      deps.playAction("benchmarkReveal");
    },
  });
  const offlineSummary = createOfflineSummary({
    isReducedMotion: () => deps.uiCtx.prefs().reducedMotion,
    onShown: () => {
      deps.playAction("offlineSummary");
    },
  });
  return { goldenPin, squawkTicker, surgeBand, benchmarkModal, offlineSummary };
}

function createV9Overlays(uiCtx: UiContext, isTakeoverActive: () => boolean) {
  return {
    seatSheet: createSeatSheet(uiCtx),
    playbooksSheet: createPlaybooksSheet(uiCtx),
    postmortemModal: createPostmortemModal(uiCtx, { isBlocked: isTakeoverActive }),
    okrModal: createOkrModal(),
    reviewSkim: createReviewQueueSkimView(uiCtx),
  };
}

function tryV9ShortcutAction(
  state: GameState | null,
  uiCtx: UiContext,
  kind: "latch" | "skim",
): boolean {
  if (state === null) return false;
  const auto = selectAct1AutomationView(state);
  if (kind === "latch") {
    if (!auto.promptLatchUnlocked) return false;
    uiCtx.dispatch({ type: "TogglePromptLatch" });
    return true;
  }
  if (!auto.batchSkimUnlocked || !auto.canBatchSkim) return false;
  uiCtx.dispatch({ type: "BatchSkimBoilerplate" });
  return true;
}

function wireV9Bus(
  v9: ReturnType<typeof createV9Overlays>,
  getState: () => GameState | null,
  uiCtx: UiContext,
): () => void {
  return registerV9OverlayHandlers({
    openSeatSheet: (seatId, opener) => {
      v9.seatSheet.open(seatId, opener);
    },
    openPlaybooksSheet: (opener) => {
      v9.playbooksSheet.open(opener);
    },
    openOkrModal: (opener) => {
      v9.okrModal.open(opener);
    },
    togglePromptLatch: () => tryV9ShortcutAction(getState(), uiCtx, "latch"),
    batchSkim: () => tryV9ShortcutAction(getState(), uiCtx, "skim"),
  });
}

function assembleOverlays(
  core: ReturnType<typeof createCoreOverlays>,
  v9: ReturnType<typeof createV9Overlays>,
  toastBridge: UiView,
  openConflict?: () => void,
): V6Overlays {
  return {
    ticker: core.squawkTicker.element,
    surgeBand: core.surgeBand.element,
    views: [
      core.goldenPin,
      core.squawkTicker,
      core.surgeBand,
      core.benchmarkModal,
      v9.seatSheet,
      v9.playbooksSheet,
      v9.postmortemModal,
      v9.okrModal,
      v9.reviewSkim,
      toastBridge,
    ],
    openConflict: openConflict ?? (() => undefined),
    showOfflineSummary: (summary) => core.offlineSummary.show(summary),
    openSeatSheet: (seatId, opener) => {
      v9.seatSheet.open(seatId, opener);
    },
    openPlaybooksSheet: (opener) => {
      v9.playbooksSheet.open(opener);
    },
    openOkrModal: (opener) => {
      v9.okrModal.open(opener);
    },
  };
}

/** Instantiates and mounts all V6/V9 overlay surfaces cleanly without touching Act 1 t=0. */
export function createV6Overlays(deps: V6OverlayDeps): V6Overlays {
  const isTakeoverActive = (): boolean => Boolean(deps.appEl.dataset["takeover"]);
  let latestState: GameState | null = null;
  const core = createCoreOverlays(deps, isTakeoverActive);
  const v9 = createV9Overlays(deps.uiCtx, isTakeoverActive);
  const unregisterBus = wireV9Bus(v9, () => latestState, deps.uiCtx);
  deps.appEl.append(core.surgeBand.element, core.goldenPin.element);
  const toastBridge = createV6ToastBridge(
    deps.pushToast,
    core.offlineSummary.element,
    (state) => {
      latestState = state;
    },
    () => {
      unregisterBus();
      core.offlineSummary.destroy();
    },
  );
  return assembleOverlays(core, v9, toastBridge, deps.openConflict);
}
