/**
 * The single Notification Slot (`section.notice-slot`), docked directly above the Prompt/LGTM dock: AT MOST
 * ONE card, chosen by `pickNotice` (DM decision → challenge → warning → urgent Squawk → toast).
 * Celebration toasts queue one at a time and their 4s timer only runs while they are on screen.
 * The Golden Prompt has its own pinned row and calm banter rides the Squawk Ticker instead.
 * The card DOM is rebuilt only when the chosen item changes; ticking countdowns use guarded writes.
 */
import type { SquawkBanner, SquawkChannelId } from "../core/squawk-types";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { el, writeHidden } from "./dom";
import { enqueueToasts, toastsForEvents } from "./event-toast-model";
import type { ToastItem } from "./event-toast-model";
import {
  buildChallengeCard,
  buildDmCard,
  buildToastCard,
  buildUrgentCard,
  buildWarningCard,
  updateChallengeCard,
} from "./notice-cards";
import type { ChallengeCard } from "./notice-cards";
import { noticeLane, pickNotice } from "./notice-model";
import type { NoticeItem } from "./notice-model";
import type { UiContext, UiView } from "./view";

/** Celebration toasts auto-dismiss after this long on screen. */
export const TOAST_VISIBLE_MS = 4000;

/** Hooks the composition root passes (open Squawk on an urgent alert tap, takeover state). */
export interface NoticeSlotCallbacks {
  readonly onOpenChannel?: (channelId: SquawkChannelId) => void;
  readonly isTakeoverActive?: () => boolean;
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
  private challenge: ChallengeCard | null = null;
  private lastState: GameState | null = null;
  private destroyed = false;

  constructor(
    private readonly ctx: UiContext,
    private readonly callbacks: NoticeSlotCallbacks,
  ) {
    this.element.setAttribute("aria-label", "Notifications");
    this.element.hidden = true;
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.lastState = state;
    if (events.some((event) => event.type === "IncidentResolved")) {
      const stale = state.squawk.activeBanners.filter((banner) => banner.channelId === "incidents");
      if (stale.length > 0) {
        queueMicrotask(() => {
          if (this.destroyed) return;
          for (const banner of stale) {
            this.ctx.dispatch({ type: "SquawkDismissBanner", bannerId: banner.id });
          }
        });
      }
    }
    this.enqueue(toastsForEvents(events, state));
    this.render(state);
  }

  pushToast(toast: ToastItem): void {
    this.enqueue([toast]);
    if (this.lastState) this.render(this.lastState);
  }

  destroy(): void {
    this.destroyed = true;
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
    const suppressUrgent = this.callbacks.isTakeoverActive?.() ?? false;
    const item = pickNotice(state, this.activeToast, suppressUrgent);
    const uncensored = this.ctx.prefs().uncensoredChat;
    const key = item === null ? "" : `${item.key}:${uncensored ? "u" : "c"}`;
    if (key !== this.renderedKey) {
      this.renderedKey = key;
      this.challenge = null;
      const node = item ? this.buildCard(item, uncensored) : null;
      if (item && node) node.dataset["lane"] = noticeLane(item);
      this.element.replaceChildren(...(node ? [node] : []));
      writeHidden(this.element, item === null);
    }
    if (item?.kind === "challenge" && this.challenge) {
      updateChallengeCard(this.challenge, item.challenge);
    }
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
      case "challenge":
        this.challenge = buildChallengeCard();
        return this.challenge.element;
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
    const onOpen = (): void => {
      dispatch({ type: "SquawkDismissBanner", bannerId: banner.id });
      dispatch({ type: "SquawkMarkChannelRead", channelId: banner.channelId });
      this.callbacks.onOpenChannel?.(banner.channelId);
    };
    const onDismiss = (): void => {
      dispatch({ type: "SquawkDismissBanner", bannerId: banner.id });
    };
    return buildUrgentCard(banner, uncensored, onOpen, onDismiss);
  }
}

/** Creates the single Notification Slot mounted directly above the Prompt/LGTM dock. */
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
