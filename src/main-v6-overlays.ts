/**
 * Cross-wave integration contract (§5.3) between Wave 3A (`main-v6-playfield.ts`)
 * and Wave 3B (`main-v6-overlays.ts`): wires Golden Pin, Squawk Ticker, Surge Band,
 * V6 celebration toasts, Benchmark-Chart Parody Modal, and Offline Agent Summary Dialog.
 */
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
}

function shouldSuppressInfoToast(state: GameState): boolean {
  return (
    state.squawk.pendingDmDecision !== null || state.events.activeEvent?.kind === "golden_prompt"
  );
}

function createV6ToastBridge(
  pushToast: (toast: ToastItem) => void,
  offlineElement: HTMLElement,
  onDestroy: () => void,
): UiView {
  return {
    element: offlineElement,
    update(state, events) {
      if (shouldSuppressInfoToast(state)) return;
      for (const toast of v6ToastsForEvents(events, state)) pushToast(toast);
    },
    destroy() {
      onDestroy();
    },
  };
}

/** Instantiates and mounts all Wave 3B V6 overlay surfaces cleanly without touching Act 1 t=0. */
export function createV6Overlays(deps: V6OverlayDeps): V6Overlays {
  const isTakeoverActive = (): boolean => Boolean(deps.appEl.dataset["takeover"]);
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
  deps.appEl.append(surgeBand.element, goldenPin.element);
  const toastBridge = createV6ToastBridge(deps.pushToast, offlineSummary.element, () => {
    offlineSummary.destroy();
  });
  return {
    ticker: squawkTicker.element,
    surgeBand: surgeBand.element,
    views: [goldenPin, squawkTicker, surgeBand, benchmarkModal, toastBridge],
    openConflict: deps.openConflict ?? (() => undefined),
    showOfflineSummary: (summary) => offlineSummary.show(summary),
  };
}
