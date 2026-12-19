/**
 * Unified Squawk stream panel (`div.sq.sq-pane`): the active DM decision pinned at the top with
 * tactile Decline / Accept keys, a "3 new messages · Mark all read" bar, one unread-first feed of
 * every channel and DM (newest on top), and a bottom-pinned typing bar. Opening Squawk marks
 * everything read in core, so the panel keeps this session's "New" snapshot (see squawk-session)
 * until Squawk closes (app-nav writes `data-shown` on this element) or the player marks all read.
 */
import { selectTeachTheBotView } from "../core/selectors/v9-selectors";
import type { SquawkChannelId, SquawkDmDecision } from "../core/squawk-types";
import type { GameState, TeachOfferState } from "../core/state";
import { button, el, writeAttr, writeClass, writeHidden, writeText } from "./dom";
import { appendEmojiText } from "./reaction-icons";
import { createAvatar, createSquawkFeed } from "./squawk-feed";
import type { SquawkFeedView } from "./squawk-feed";
import { createSquawkJump, type SquawkJumpView } from "./squawk-jump";
import {
  buildUnifiedMessages,
  clampActiveChannel,
  displayName,
  lineText,
  typingText,
} from "./squawk-model";
import type { UnifiedSquawkMessage } from "./squawk-model";
import { newCountLabel, newMessageCount, nextKeptUnread } from "./squawk-session";
import { buildTeachOfferCard } from "./v9-teach-card";
import type { UiContext, UiView } from "./view";

/** Squawk panel contract: mount `element` in the Squawk pane or desktop left rail. */
export interface SquawkPanelView extends UiView {
  selectChannel(channelId: SquawkChannelId): void;
  getActiveChannel(): SquawkChannelId;
}

const EMPTY_COPY = "No messages yet — ship a PR to get the team talking.";
/** The feed has one stream now; the key only resets it when censoring flips. */
const STREAM_KEY = "stream";

function buildTypingBar(): { readonly bar: HTMLParagraphElement; readonly label: HTMLSpanElement } {
  const bar = el("p", "typing");
  bar.setAttribute("aria-live", "polite");
  const dots = el("span", "dots");
  dots.setAttribute("aria-hidden", "true");
  dots.append(el("i"), el("i"), el("i"));
  const label = el("span");
  bar.append(dots, label);
  return { bar, label };
}

/** Normalizes DM origin pills to `"DM"` so sender names are never repeated (`Dana Okafor [DM]`). */
export function normalizeOriginPill(item: UnifiedSquawkMessage): UnifiedSquawkMessage {
  return item.originTone === "dm" ? { ...item, originLabel: "DM" } : item;
}

function buildDecisionCard(
  decision: SquawkDmDecision,
  uncensored: boolean,
  onAnswer: (accept: boolean) => void,
): HTMLDivElement {
  const card = el("div", "sq-decision");
  card.setAttribute("role", "group");
  const sender = displayName(decision.sender);
  const text = lineText(decision.lineId, decision.vars, uncensored);
  card.setAttribute("aria-label", `Decision from ${sender}: ${text}`);

  const head = el("div", "sq-decision-head");
  const origin = el("span", "msg-origin", "DM");
  origin.dataset["tone"] = "dm";
  head.append(
    createAvatar(decision.sender, true),
    el("span", "who", sender),
    origin,
    el("span", "chip chip-accent", "Decision"),
  );

  const acts = el("div", "sq-decision-acts");
  const decline = button("tactile-btn");
  appendEmojiText(decline, decision.declineLabel);
  decline.addEventListener("click", () => {
    onAnswer(false);
  });
  const accept = button("tactile-btn tactile-gold");
  appendEmojiText(accept, decision.acceptLabel);
  accept.addEventListener("click", () => {
    onAnswer(true);
  });
  acts.append(decline, accept);

  const body = el("p", "sq-decision-body");
  appendEmojiText(body, text);
  card.append(head, body, acts);
  return card;
}

function buildFeedHead(onMarkRead: () => void): {
  readonly head: HTMLDivElement;
  readonly count: HTMLSpanElement;
} {
  const head = el("div", "sq-feed-head");
  const count = el("span", "sq-new-count");
  count.setAttribute("aria-live", "polite");
  const markRead = button("btn btn-sm btn-ghost sq-mark-read", "Mark all read");
  markRead.addEventListener("click", onMarkRead);
  head.append(count, markRead);
  head.hidden = true;
  return { head, count };
}

class SquawkPanelController {
  readonly element = el("div", "sq sq-pane");
  private readonly feed: SquawkFeedView = createSquawkFeed();
  private readonly jump: SquawkJumpView = createSquawkJump(this.feed.element);
  private readonly decisionSlot = el("div", "sq-decision-slot");
  private readonly empty = el("p", "sq-empty", EMPTY_COPY);
  private readonly typing = buildTypingBar();
  private activeChannel: SquawkChannelId = "general";
  private lastState: GameState | null = null;
  private lastDecisionKey = "";
  private keptUnread: ReadonlySet<string> = new Set();
  private wasShown = false;
  private readonly feedHead = buildFeedHead(() => {
    this.markAllRead();
  });

  constructor(private readonly ctx: UiContext) {
    this.decisionSlot.hidden = true;
    this.feed.element.tabIndex = -1;
    const body = el("div", "sq-pane-body");
    body.append(
      this.decisionSlot,
      this.feedHead.head,
      this.feed.element,
      this.jump.element,
      this.empty,
    );
    this.element.append(body, this.typing.bar);
  }

  private markAllRead(): void {
    this.keptUnread = new Set();
    if (this.feedHead.head.contains(document.activeElement)) this.feed.element.focus();
    this.ctx.dispatch({ type: "SquawkMarkAllRead" });
    if (this.lastState) this.render(this.lastState);
  }

  private syncSession(state: GameState): void {
    const isShown = this.element.dataset["shown"] === "true";
    this.keptUnread = nextKeptUnread({
      kept: this.keptUnread,
      squawk: state.squawk,
      wasShown: this.wasShown,
      isShown,
    });
    this.wasShown = isShown;
  }

  selectChannel(channelId: SquawkChannelId): void {
    this.activeChannel = channelId;
    if (this.lastState) this.render(this.lastState);
  }

  getActiveChannel(): SquawkChannelId {
    return this.activeChannel;
  }

  update(state: GameState): void {
    this.lastState = state;
    this.syncSession(state);
    this.render(state);
  }

  destroy(): void {
    this.jump.destroy();
    this.feed.clear();
    this.element.remove();
  }

  private updateDecisionSlot(
    decision: SquawkDmDecision | null,
    teachOffer: TeachOfferState | null,
    uncensored: boolean,
  ): void {
    const decisionKey = decision ? `${decision.id}:${uncensored ? "u" : "m"}` : "";
    const teachKey = teachOffer ? `${teachOffer.ruleId}:${teachOffer.bugType}` : "";
    const key = `${decisionKey}|${teachKey}`;
    const hasAny = decision !== null || teachOffer !== null;
    writeHidden(this.decisionSlot, !hasAny);
    if (key === this.lastDecisionKey) return;
    this.lastDecisionKey = key;
    if (!hasAny) {
      this.decisionSlot.replaceChildren();
      return;
    }
    const cards: HTMLElement[] = [];
    if (decision !== null) {
      cards.push(
        buildDecisionCard(decision, uncensored, (accept) => {
          if (this.decisionSlot.contains(document.activeElement)) this.feed.element.focus();
          this.ctx.dispatch({ type: "SquawkAnswerDm", decisionId: decision.id, accept });
        }),
      );
    }
    if (teachOffer !== null) {
      cards.push(
        buildTeachOfferCard(teachOffer, (accept) => {
          if (this.decisionSlot.contains(document.activeElement)) this.feed.element.focus();
          this.ctx.dispatch({ type: "RespondTeachOffer", accept });
        }),
      );
    }
    this.decisionSlot.replaceChildren(...cards);
  }

  private render(state: GameState): void {
    this.activeChannel = clampActiveChannel(state.squawk, this.activeChannel);
    const uncensored = this.ctx.prefs().uncensoredChat;
    const teachOffer = selectTeachTheBotView(state).pendingOffer;
    this.updateDecisionSlot(state.squawk.pendingDmDecision, teachOffer, uncensored);
    const items = buildUnifiedMessages(state.squawk, this.keptUnread).map(normalizeOriginPill);
    this.feed.update(items, STREAM_KEY, uncensored);
    const unreadCount = newMessageCount(items);
    const label = newCountLabel(unreadCount);
    this.jump.update(unreadCount);
    writeHidden(this.feedHead.head, label === "");
    writeText(this.feedHead.count, label);
    writeAttr(this.element, "data-new", label === "" ? null : "true");
    const hasPinned = state.squawk.pendingDmDecision !== null || teachOffer !== null;
    writeHidden(this.empty, items.length > 0 || hasPinned);
    const typing = typingText(state.squawk.roster);
    writeText(this.typing.label, typing);
    writeClass(this.typing.bar, "is-empty", typing === "");
  }
}

/** Creates the unified unread-first Squawk stream panel. */
export function createSquawkPanel(ctx: UiContext): SquawkPanelView {
  const controller = new SquawkPanelController(ctx);
  return {
    element: controller.element,
    selectChannel: (channelId) => {
      controller.selectChannel(channelId);
    },
    getActiveChannel: () => controller.getActiveChannel(),
    update: (state) => {
      controller.update(state);
    },
    destroy: () => {
      controller.destroy();
    },
  };
}
