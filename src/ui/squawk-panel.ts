/**
 * Unified unread-first Squawk stream panel (`div.sq.sq-pane`): sticky filter bar
 * (`All | Unread (N) | Decisions` + `Mark all read`), inline pending DM decision card with 44px
 * Decline / Accept buttons, chronological unified message feed, and bottom-pinned typing bar.
 */
import type { SquawkChannelId, SquawkDmDecision } from "../core/squawk-types";
import type { GameState } from "../core/state";
import { button, el, writeAttr, writeClass, writeDisabled, writeHidden, writeText } from "./dom";
import { formatBadge } from "./format";
import { createAvatar, createSquawkFeed } from "./squawk-feed";
import type { SquawkFeedView } from "./squawk-feed";
import type { SquawkStreamFilter } from "./squawk-model";
import {
  buildUnifiedMessages,
  clampActiveChannel,
  displayName,
  dmChannelId,
  lineText,
  originPillLabel,
  pendingDecisionCount,
  typingText,
  unreadTotal,
} from "./squawk-model";
import type { UiContext, UiView } from "./view";

/** Squawk panel contract: mount `element` in the Squawk pane or desktop left rail. */
export interface SquawkPanelView extends UiView {
  selectChannel(channelId: SquawkChannelId): void;
  getActiveChannel(): SquawkChannelId;
}

const EMPTY_COPY: Readonly<Record<SquawkStreamFilter, string>> = {
  all: "No messages yet — ship a PR to get the team talking.",
  unread: "All caught up!",
  decisions: "No pending coworker decisions right now.",
};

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

interface FilterChip {
  readonly button: HTMLButtonElement;
  readonly count: HTMLSpanElement | null;
}

function buildFilterChip(
  label: string,
  withCount: boolean,
  accent: boolean,
  onClick: () => void,
): FilterChip {
  const node = button("sq-filter");
  node.append(el("span", "", label));
  const count = withCount ? el("span", accent ? "badge badge-accent" : "sq-chip-count") : null;
  if (count) {
    count.hidden = true;
    node.append(count);
  }
  node.addEventListener("click", onClick);
  return { button: node, count };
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
  const decline = button("btn", decision.declineLabel);
  decline.addEventListener("click", () => {
    onAnswer(false);
  });
  const accept = button("btn btn-primary", decision.acceptLabel);
  accept.addEventListener("click", () => {
    onAnswer(true);
  });
  acts.append(decline, accept);

  card.append(head, el("p", "sq-decision-body", text), acts);
  return card;
}

class SquawkPanelController {
  readonly element = el("div", "sq sq-pane");
  private readonly feed: SquawkFeedView = createSquawkFeed();
  private readonly decisionSlot = el("div", "sq-decision-slot");
  private readonly empty = el("div", "sq-empty");
  private readonly emptyMsg = el("p", "sq-empty-msg");
  private readonly showAllBtn = button("btn sq-empty-btn", "Show all messages");
  private readonly typing = buildTypingBar();
  private readonly filters: Readonly<Record<SquawkStreamFilter, FilterChip>>;
  private readonly markAllRead: HTMLButtonElement;
  private filter: SquawkStreamFilter = "unread";
  private activeChannel: SquawkChannelId = "general";
  private lastState: GameState | null = null;
  private lastDecisionKey = "";

  constructor(private readonly ctx: UiContext) {
    this.filters = {
      all: buildFilterChip("All", false, false, () => {
        this.setFilter("all");
      }),
      unread: buildFilterChip("Unread", true, true, () => {
        this.setFilter("unread");
      }),
      decisions: buildFilterChip("Decisions", true, true, () => {
        this.setFilter("decisions");
      }),
    };
    this.markAllRead = button("btn btn-ghost btn-sm sq-mark-read", "Mark all read");
    this.markAllRead.addEventListener("click", () => {
      this.ctx.dispatch({ type: "SquawkMarkAllRead" });
    });
    this.showAllBtn.addEventListener("click", () => {
      this.setFilter("all");
    });
    this.empty.append(this.emptyMsg, this.showAllBtn);
    this.buildLayout();
  }

  private buildLayout(): void {
    const bar = el("div", "sq-bar");
    const group = el("div", "sq-filters");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", "Squawk stream filter");
    group.append(
      this.filters.all.button,
      this.filters.unread.button,
      this.filters.decisions.button,
    );
    bar.append(group, this.markAllRead);

    this.decisionSlot.hidden = true;
    const body = el("div", "sq-pane-body");
    body.append(this.decisionSlot, this.feed.element, this.empty);
    this.element.append(bar, body, this.typing.bar);
    this.syncFilterButtons();
  }

  private setFilter(next: SquawkStreamFilter): void {
    if (this.filter === next) return;
    this.filter = next;
    this.syncFilterButtons();
    if (this.lastState) this.render(this.lastState);
  }

  private syncFilterButtons(): void {
    for (const key of ["all", "unread", "decisions"] as const) {
      writeAttr(this.filters[key].button, "aria-pressed", String(this.filter === key));
    }
  }

  selectChannel(channelId: SquawkChannelId): void {
    this.activeChannel = channelId;
    if (this.filter !== "all") {
      this.filter = "all";
      this.syncFilterButtons();
    }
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
    const hadFocus = this.decisionSlot.contains(document.activeElement);
    writeHidden(this.decisionSlot, decision === null);
    if (key === this.lastDecisionKey) return;
    this.lastDecisionKey = key;
    if (decision === null) {
      this.decisionSlot.replaceChildren();
      if (hadFocus) this.filters[this.filter].button.focus();
      return;
    }
    const card = buildDecisionCard(decision, uncensored, (accept) => {
      this.ctx.dispatch({ type: "SquawkAnswerDm", decisionId: decision.id, accept });
      if (this.decisionSlot.contains(document.activeElement)) {
        this.filters[this.filter].button.focus();
      }
    });
    this.decisionSlot.replaceChildren(card);
  }

  private render(state: GameState): void {
    this.activeChannel = clampActiveChannel(state.squawk, this.activeChannel);
    const uncensored = this.ctx.prefs().uncensoredChat;
    const unread = unreadTotal(state.squawk);
    const decisions = pendingDecisionCount(state.squawk);

    const unreadBadge = formatBadge(unread);
    if (this.filters.unread.count) {
      writeText(this.filters.unread.count, unreadBadge);
      writeHidden(this.filters.unread.count, unreadBadge === "");
    }
    const decBadge = formatBadge(decisions);
    if (this.filters.decisions.count) {
      writeText(this.filters.decisions.count, decBadge);
      writeHidden(this.filters.decisions.count, decBadge === "");
    }
    writeDisabled(this.markAllRead, unread === 0);

    this.updateDecisionSlot(state.squawk.pendingDmDecision, uncensored);
    const items = buildUnifiedMessages(state.squawk, this.filter);
    this.feed.update(items, this.filter, uncensored);
    const showEmpty = items.length === 0 && state.squawk.pendingDmDecision === null;
    writeHidden(this.empty, !showEmpty);
    writeText(this.emptyMsg, EMPTY_COPY[this.filter]);
    writeHidden(this.showAllBtn, this.filter !== "unread");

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
