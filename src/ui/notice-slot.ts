/**
 * The single Notification Slot (`section.notice-slot`), docked directly above the Prompt/LGTM dock: AT MOST
 * ONE card, chosen by `pickNotice` (DM decision → Golden Prompt → warning → urgent Squawk → toast
 * → calm peek). Celebration toasts queue one at a time and their 4s timer only runs while they are
 * on screen; when a toast finishes and a calm Squawk peek is waiting, the peek gets its full 5.5s
 * turn before the next queued toast, so routine celebrations never bury the team's banter.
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
  buildGoldenCard,
  buildPeekCard,
  buildToastCard,
  buildUrgentCard,
  buildWarningCard,
  updateChallengeCard,
  updateGoldenCard,
} from "./notice-cards";
import type { ChallengeCard, GoldenCard } from "./notice-cards";
import { calmPeekBanner, noticeLane, pickNotice } from "./notice-model";
import type { NoticeItem } from "./notice-model";
import type { UiContext, UiView } from "./view";

/** Celebration toasts auto-dismiss after this long on screen. */
export const TOAST_VISIBLE_MS = 4000;
/** Calm Squawk feed peeks auto-dismiss after this long on screen. */
export const PEEK_VISIBLE_MS = 5500;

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
  private peekTimer: ReturnType<typeof setTimeout> | undefined;
  private peekBannerId: string | null = null;
  /** A toast just finished while a calm peek waited: the peek goes next, ahead of queued toasts. */
  private peekTurn = false;
  private renderedKey = "";
  private golden: GoldenCard | null = null;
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
    clearTimeout(this.peekTimer);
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
    if (this.lastState) {
      this.peekTurn = calmPeekBanner(this.lastState) !== null;
      this.render(this.lastState);
    }
  }

  private render(state: GameState): void {
    const suppressUrgent = this.callbacks.isTakeoverActive?.() ?? false;
    const item = pickNotice(state, this.activeToast, suppressUrgent, this.peekTurn);
    if (this.peekTurn && item?.kind !== "peek") this.peekTurn = false;
    const uncensored = this.ctx.prefs().uncensoredChat;
    const key = item === null ? "" : `${item.key}:${uncensored ? "u" : "c"}`;
    if (key !== this.renderedKey) {
      this.renderedKey = key;
      this.golden = null;
      this.challenge = null;
      const node = item ? this.buildCard(item, uncensored) : null;
      if (item && node) node.dataset["lane"] = noticeLane(item);
      this.element.replaceChildren(...(node ? [node] : []));
      writeHidden(this.element, item === null);
    }
    if (item?.kind === "golden" && this.golden) updateGoldenCard(this.golden, item.golden);
    if (item?.kind === "challenge" && this.challenge) {
      updateChallengeCard(this.challenge, item.challenge);
    }
    this.syncToastTimer(item);
    this.syncPeekTimer(item);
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

  /** Calm Squawk peeks auto-dismiss after 5.5s on screen via `SquawkDismissBanner`. */
  private syncPeekTimer(item: NoticeItem | null): void {
    if (item?.kind !== "peek") {
      clearTimeout(this.peekTimer);
      this.peekTimer = undefined;
      this.peekBannerId = null;
      return;
    }
    const { id } = item.banner;
    if (this.peekBannerId === id && this.peekTimer !== undefined) return;
    clearTimeout(this.peekTimer);
    this.peekBannerId = id;
    this.peekTimer = setTimeout(() => {
      this.peekTimer = undefined;
      this.peekBannerId = null;
      this.ctx.dispatch({ type: "SquawkDismissBanner", bannerId: id });
    }, PEEK_VISIBLE_MS);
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
      case "golden":
        this.golden = buildGoldenCard(() => {
          dispatch({ type: "TapGoldenPrompt" });
        });
        return this.golden.element;
      case "warning":
        return buildWarningCard(item.warning);
      case "urgent":
        return this.buildBanner(item.banner, uncensored, "urgent");
      case "toast":
        return buildToastCard(item.toast, () => {
          this.dismissToast();
        });
      case "peek":
        return this.buildBanner(item.banner, uncensored, "peek");
    }
  }

  private buildBanner(
    banner: SquawkBanner,
    uncensored: boolean,
    kind: "urgent" | "peek",
  ): HTMLElement {
    const { dispatch } = this.ctx;
    const onOpen = (): void => {
      dispatch({ type: "SquawkDismissBanner", bannerId: banner.id });
      dispatch({ type: "SquawkMarkChannelRead", channelId: banner.channelId });
      this.callbacks.onOpenChannel?.(banner.channelId);
    };
    const onDismiss = (): void => {
      dispatch({ type: "SquawkDismissBanner", bannerId: banner.id });
    };
    return kind === "urgent"
      ? buildUrgentCard(banner, uncensored, onOpen, onDismiss)
      : buildPeekCard(banner, uncensored, { onOpen, onDismiss }, PEEK_VISIBLE_MS);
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
