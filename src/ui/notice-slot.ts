/**
 * The single calm Notification Slot (`section.notice-slot`) right under the header: shows AT MOST
 * ONE card, chosen by `pickNotice` (DM decision → Golden Prompt → warning → urgent Squawk → toast).
 * Celebration toasts queue one at a time and their 4s timer only runs while they are on screen.
 * The card DOM is rebuilt only when the chosen item changes; ticking countdowns use guarded writes.
 */
import type { SquawkBanner, SquawkChannelId } from "../core/squawk-types";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { el, writeHidden } from "./dom";
import { enqueueToasts, toastsForEvents } from "./event-toast-model";
import type { ToastItem } from "./event-toast-model";
import {
  buildDmCard,
  buildGoldenCard,
  buildToastCard,
  buildUrgentCard,
  buildWarningCard,
  updateGoldenCard,
} from "./notice-cards";
import type { GoldenCard } from "./notice-cards";
import { pickNotice } from "./notice-model";
import type { NoticeItem } from "./notice-model";
import type { UiContext, UiView } from "./view";

/** Celebration toasts auto-dismiss after this long on screen. */
export const TOAST_VISIBLE_MS = 4000;

/** Hooks the composition root passes (open Squawk on an urgent alert tap). */
export interface NoticeSlotCallbacks {
  readonly onOpenChannel?: (channelId: SquawkChannelId) => void;
}

/** Notice slot view; `pushToast` lets the shell surface the offline catch-up as a toast. */
export interface NoticeSlotView extends UiView {
  pushToast(toast: ToastItem): void;
}

class NoticeSlotController {
  readonly element = el("section", "notice-slot");
  private queue: readonly ToastItem[] = [];
  private activeToast: ToastItem | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  private renderedKey = "";
  private golden: GoldenCard | null = null;
  private lastState: GameState | null = null;

  constructor(
    private readonly ctx: UiContext,
    private readonly callbacks: NoticeSlotCallbacks,
  ) {
    this.element.setAttribute("aria-label", "Notifications");
    this.element.hidden = true;
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.lastState = state;
    this.enqueue(toastsForEvents(events, state));
    this.render(state);
  }

  pushToast(toast: ToastItem): void {
    this.enqueue([toast]);
    if (this.lastState) this.render(this.lastState);
  }

  destroy(): void {
    clearTimeout(this.toastTimer);
    this.element.remove();
  }

  private enqueue(incoming: readonly ToastItem[]): void {
    if (incoming.length === 0) return;
    this.queue = enqueueToasts(this.queue, incoming);
    if (this.activeToast === null) this.nextToast();
  }

  private nextToast(): void {
    clearTimeout(this.toastTimer);
    this.toastTimer = undefined;
    const [next, ...rest] = this.queue;
    this.queue = rest;
    this.activeToast = next ?? null;
  }

  private dismissToast(): void {
    this.nextToast();
    if (this.lastState) this.render(this.lastState);
  }

  private render(state: GameState): void {
    const item = pickNotice(state, this.activeToast);
    const uncensored = this.ctx.prefs().uncensoredChat;
    const key = item === null ? "" : `${item.key}:${uncensored ? "u" : "c"}`;
    if (key !== this.renderedKey) {
      this.renderedKey = key;
      this.golden = null;
      this.element.replaceChildren(...(item ? [this.buildCard(item, uncensored)] : []));
      writeHidden(this.element, item === null);
    }
    if (item?.kind === "golden" && this.golden) updateGoldenCard(this.golden, item.golden);
    this.syncToastTimer(item);
  }

  /** The visible toast's timer runs only while it is actually on screen (pauses under DMs etc.). */
  private syncToastTimer(item: NoticeItem | null): void {
    const showing = item?.kind === "toast";
    if (!showing) {
      clearTimeout(this.toastTimer);
      this.toastTimer = undefined;
      return;
    }
    this.toastTimer ??= setTimeout(() => {
      this.toastTimer = undefined;
      this.dismissToast();
    }, TOAST_VISIBLE_MS);
  }

  private buildCard(item: NoticeItem, uncensored: boolean): HTMLElement {
    const { dispatch } = this.ctx;
    switch (item.kind) {
      case "dm": {
        const decisionId = item.decision.id;
        return buildDmCard(item.decision, uncensored, (accept) => {
          dispatch({ type: "SquawkAnswerDm", decisionId, accept });
        });
      }
      case "golden":
        this.golden = buildGoldenCard(() => {
          dispatch({ type: "TapGoldenPrompt" });
        });
        return this.golden.element;
      case "warning":
        return buildWarningCard(item.warning);
      case "urgent":
        return this.buildUrgent(item.banner, uncensored);
      case "toast":
        return buildToastCard(item.toast, () => {
          this.dismissToast();
        });
    }
  }

  private buildUrgent(banner: SquawkBanner, uncensored: boolean): HTMLElement {
    const { dispatch } = this.ctx;
    return buildUrgentCard(
      banner,
      uncensored,
      () => {
        dispatch({ type: "SquawkDismissBanner", bannerId: banner.id });
        dispatch({ type: "SquawkMarkChannelRead", channelId: banner.channelId });
        this.callbacks.onOpenChannel?.(banner.channelId);
      },
      () => {
        dispatch({ type: "SquawkDismissBanner", bannerId: banner.id });
      },
    );
  }
}

/** Creates the single Notification Slot mounted between the header and the ticket bar. */
export function createNoticeSlot(
  ctx: UiContext,
  callbacks: NoticeSlotCallbacks = {},
): NoticeSlotView {
  const controller = new NoticeSlotController(ctx, callbacks);
  return {
    element: controller.element,
    pushToast: (toast) => {
      controller.pushToast(toast);
    },
    update: (state, events) => {
      controller.update(state, events);
    },
    destroy: () => {
      controller.destroy();
    },
  };
}
