/**
 * Unified Squawk stream panel (`div.sq.sq-pane`): the active DM decision pinned at the top with
 * tactile Decline / Accept keys, one chronological feed of every channel and DM (no filters; opening
 * Squawk marks everything read), and a bottom-pinned typing bar.
 */
import type { SquawkChannelId, SquawkDmDecision } from "../core/squawk-types";
import type { GameState } from "../core/state";
import { button, el, writeClass, writeHidden, writeText } from "./dom";
import { appendEmojiText } from "./reaction-icons";
import { createAvatar, createSquawkFeed } from "./squawk-feed";
import type { SquawkFeedView } from "./squawk-feed";
import {
  buildUnifiedMessages,
  clampActiveChannel,
  displayName,
  dmChannelId,
  lineText,
  originPillLabel,
  typingText,
} from "./squawk-model";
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
  const origin = el("span", "msg-origin", originPillLabel(dmChannelId(decision.sender)));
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

class SquawkPanelController {
  readonly element = el("div", "sq sq-pane");
  private readonly feed: SquawkFeedView = createSquawkFeed();
  private readonly decisionSlot = el("div", "sq-decision-slot");
  private readonly empty = el("p", "sq-empty", EMPTY_COPY);
  private readonly typing = buildTypingBar();
  private activeChannel: SquawkChannelId = "general";
  private lastState: GameState | null = null;
  private lastDecisionKey = "";

  constructor(private readonly ctx: UiContext) {
    this.decisionSlot.hidden = true;
    this.feed.element.tabIndex = -1;
    const body = el("div", "sq-pane-body");
    body.append(this.decisionSlot, this.feed.element, this.empty);
    this.element.append(body, this.typing.bar);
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
    this.render(state);
  }

  destroy(): void {
    this.feed.clear();
    this.element.remove();
  }

  private updateDecisionSlot(decision: SquawkDmDecision | null, uncensored: boolean): void {
    const key = decision ? `${decision.id}:${uncensored ? "u" : "m"}` : "";
    writeHidden(this.decisionSlot, decision === null);
    if (key === this.lastDecisionKey) return;
    this.lastDecisionKey = key;
    if (decision === null) {
      this.decisionSlot.replaceChildren();
      return;
    }
    const card = buildDecisionCard(decision, uncensored, (accept) => {
      if (this.decisionSlot.contains(document.activeElement)) this.feed.element.focus();
      this.ctx.dispatch({ type: "SquawkAnswerDm", decisionId: decision.id, accept });
    });
    this.decisionSlot.replaceChildren(card);
  }

  private render(state: GameState): void {
    this.activeChannel = clampActiveChannel(state.squawk, this.activeChannel);
    const uncensored = this.ctx.prefs().uncensoredChat;
    this.updateDecisionSlot(state.squawk.pendingDmDecision, uncensored);
    const items = buildUnifiedMessages(state.squawk);
    this.feed.update(items, STREAM_KEY, uncensored);
    writeHidden(this.empty, items.length > 0 || state.squawk.pendingDmDecision !== null);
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
