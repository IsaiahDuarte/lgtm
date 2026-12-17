/**
 * Desk-clipped Squawk push banners and one-tap DM decision banner (`div.banner-zone`).
 * Mount `element` directly inside `section.desk` (via `deskView.attachBannerZone`) so banners stay
 * clipped to `--desk-h` and never cover the active editor hunk or Prompt bar (design-system.md §6).
 */
import type { SquawkBanner, SquawkChannelId, SquawkDmDecision } from "../core/squawk-types";
import type { GameState } from "../core/state";
import { button, el, writeHidden } from "./dom";
import { createAvatar, createSquawkLogo } from "./squawk-feed";
import {
  bannerChannelText,
  bannerCountText,
  bannerLabel,
  displayName,
  lineText,
  selectTopBanner,
} from "./squawk-model";
import type { UiContext } from "./view";

const SWIPE_DISMISS_UP_PX = 24;

/** Callback raised when the player taps a push banner to open its channel. */
export interface SquawkBannerCallbacks {
  readonly onOpenChannel?: (channelId: SquawkChannelId) => void;
}

/** Desk-clipped push banner + DM decision banner view. */
export interface SquawkBannersView {
  readonly element: HTMLDivElement;
  update(state: GameState): void;
  destroy(): void;
}

function attachSwipeUpDismiss(target: HTMLElement, onDismiss: () => void): () => boolean {
  let startY: number | null = null;
  let dismissed = false;
  target.addEventListener("pointerdown", (event) => {
    startY = event.clientY;
    dismissed = false;
  });
  target.addEventListener("pointerup", (event) => {
    if (startY !== null && startY - event.clientY >= SWIPE_DISMISS_UP_PX) {
      dismissed = true;
      onDismiss();
    }
    startY = null;
  });
  target.addEventListener("pointercancel", () => {
    startY = null;
  });
  return () => {
    if (!dismissed) return false;
    dismissed = false;
    return true;
  };
}

function buildDmDecisionBanner(
  decision: SquawkDmDecision,
  uncensored: boolean,
  onAnswer: (accept: boolean) => void,
): HTMLDivElement {
  const senderName = displayName(decision.sender);
  const text = lineText(decision.lineId, decision.vars, uncensored);
  const card = el("div", "banner");
  card.setAttribute("role", "group");
  card.setAttribute("aria-label", `Direct message from ${senderName}: ${text}`);

  const txt = el("span", "txt");
  const meta = el("span", "meta");
  meta.append(el("b", "", senderName), document.createTextNode(" · DM"));
  const bmsg = el("span", "bmsg", text);
  txt.append(meta, bmsg);

  const acts = el("span", "acts");
  const declineBtn = button("btn", decision.declineLabel);
  declineBtn.addEventListener("click", () => {
    onAnswer(false);
  });
  const acceptBtn = button("btn btn-primary", decision.acceptLabel);
  acceptBtn.addEventListener("click", () => {
    onAnswer(true);
  });
  acts.append(declineBtn, acceptBtn);

  card.append(createAvatar(decision.sender), txt, acts);
  return card;
}

function buildPushBannerButton(
  banner: SquawkBanner,
  uncensored: boolean,
  onOpen: () => void,
  onDismiss: () => void,
): HTMLButtonElement {
  const isUrgent = banner.priority === "urgent";
  const text = lineText(banner.lineId, banner.vars, uncensored);
  const senderName = displayName(banner.sender);
  const card = button(isUrgent ? "banner incident" : "banner");
  card.setAttribute("aria-label", bannerLabel(banner, text));

  const leading = isUrgent ? createAvatar(banner.sender, true) : createSquawkLogo(28, "app-ico");
  const txt = el("span", "txt");
  const meta = el("span", "meta");
  const metaLead = isUrgent ? senderName : "Squawk";
  meta.append(
    el("b", "", metaLead),
    document.createTextNode(` · ${bannerChannelText(banner.channelId)}`),
  );
  const bmsg = el("span", "bmsg");
  if (isUrgent) bmsg.textContent = text;
  else bmsg.append(el("b", "", `${senderName}:`), document.createTextNode(` ${text}`));
  txt.append(meta, bmsg);

  const when = el("span", banner.count > 1 ? "when num" : "when", bannerCountText(banner.count));
  card.append(leading, txt, when);

  const wasSwiped = attachSwipeUpDismiss(card, onDismiss);
  card.addEventListener("click", () => {
    if (!wasSwiped()) onOpen();
  });
  return card;
}

function buildPushBannerNode(
  banner: SquawkBanner,
  peeks: number,
  uncensored: boolean,
  onOpen: () => void,
  onDismiss: () => void,
): HTMLElement {
  const card = buildPushBannerButton(banner, uncensored, onOpen, onDismiss);
  if (peeks <= 0) return card;
  const stack = el("div", "banner-stack");
  stack.setAttribute("role", "alert");
  if (peeks >= 2) {
    const p2 = el("span", "peek p2");
    p2.setAttribute("aria-hidden", "true");
    stack.append(p2);
  }
  const p1 = el("span", "peek p1");
  p1.setAttribute("aria-hidden", "true");
  stack.append(p1, card);
  return stack;
}

function bannerSignature(state: GameState, uncensored: boolean): string {
  const dm = state.squawk.pendingDmDecision;
  if (dm) return `dm:${dm.id}:${uncensored ? "1" : "0"}`;
  const { top, peeks } = selectTopBanner(state.squawk.activeBanners);
  if (!top) return "";
  return `b:${top.id}:${String(top.count)}:${String(peeks)}:${uncensored ? "1" : "0"}`;
}

function renderBannerZone(
  element: HTMLDivElement,
  state: GameState,
  uncensored: boolean,
  ctx: UiContext,
  callbacks: SquawkBannerCallbacks,
): void {
  const dm = state.squawk.pendingDmDecision;
  if (dm) {
    const node = buildDmDecisionBanner(dm, uncensored, (accept) => {
      ctx.dispatch({ type: "SquawkAnswerDm", decisionId: dm.id, accept });
    });
    element.replaceChildren(node);
    writeHidden(element, false);
    return;
  }

  const { top, peeks } = selectTopBanner(state.squawk.activeBanners);
  if (!top) {
    element.replaceChildren();
    writeHidden(element, true);
    return;
  }

  const node = buildPushBannerNode(
    top,
    peeks,
    uncensored,
    () => {
      ctx.dispatch({ type: "SquawkDismissBanner", bannerId: top.id });
      ctx.dispatch({ type: "SquawkMarkChannelRead", channelId: top.channelId });
      callbacks.onOpenChannel?.(top.channelId);
    },
    () => {
      ctx.dispatch({ type: "SquawkDismissBanner", bannerId: top.id });
    },
  );
  element.replaceChildren(node);
  writeHidden(element, false);
}

/** Creates the desk-clipped Squawk banner zone (push notifications + one-tap DM decisions). */
export function createSquawkBanners(
  ctx: UiContext,
  callbacks: SquawkBannerCallbacks = {},
): SquawkBannersView {
  const element = el("div", "banner-zone");
  element.hidden = true;
  let lastSignature = "";

  return {
    element,
    update(state) {
      const uncensored = ctx.prefs().uncensoredChat;
      const signature = bannerSignature(state, uncensored);
      if (signature === lastSignature) return;
      lastSignature = signature;
      renderBannerZone(element, state, uncensored, ctx, callbacks);
    },
    destroy() {
      element.replaceChildren();
      element.remove();
    },
  };
}
