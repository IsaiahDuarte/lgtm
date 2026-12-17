/**
 * Squawk chat panel (`div.sq.sq-pane`): always-visible one-tap channel tabs on top, the incremental
 * message feed, and a bottom-pinned typing indicator. Calm chatter lands here quietly (the Squawk tab
 * shows an unread count); only DM decisions and urgent alerts reach the Notification Slot.
 */
import type { SquawkChannelId } from "../core/squawk-types";
import type { GameState } from "../core/state";
import { el, writeClass, writeText } from "./dom";
import { createSquawkFeed } from "./squawk-feed";
import type { SquawkFeedView } from "./squawk-feed";
import { clampActiveChannel, typingText, visibleChannelEntries } from "./squawk-model";
import type { ChannelEntry } from "./squawk-model";
import { createSquawkTabs } from "./squawk-tabs";
import type { SquawkTabsView } from "./squawk-tabs";
import type { UiContext, UiView } from "./view";

/** Squawk panel contract: mount `element` in the Squawk pane. */
export interface SquawkPanelView extends UiView {
  selectChannel(channelId: SquawkChannelId): void;
  getActiveChannel(): SquawkChannelId;
}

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

function tabsSignature(
  entries: readonly ChannelEntry[],
  active: SquawkChannelId,
  roster: GameState["squawk"]["roster"],
): string {
  const rows = entries
    .map((e) => {
      const status = e.character ? roster[e.character] : "";
      return `${e.id}:${String(e.unread)}:${String(e.mentions)}:${status}`;
    })
    .join("|");
  return `${active}#${rows}`;
}

class SquawkPanelController {
  readonly element = el("div", "sq sq-pane");
  private readonly tabs: SquawkTabsView;
  private readonly feed: SquawkFeedView = createSquawkFeed();
  private readonly typing = buildTypingBar();
  private activeChannel: SquawkChannelId = "general";
  private lastState: GameState | null = null;
  private lastTabsSig = "";

  constructor(private readonly ctx: UiContext) {
    this.tabs = createSquawkTabs((channelId) => {
      this.selectChannel(channelId);
    });
    const body = el("div", "sq-pane-body");
    body.append(this.feed.element);
    this.element.append(this.tabs.element, body, this.typing.bar);
  }

  selectChannel(channelId: SquawkChannelId): void {
    this.activeChannel = channelId;
    this.ctx.dispatch({ type: "SquawkMarkChannelRead", channelId });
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

  private render(state: GameState): void {
    this.activeChannel = clampActiveChannel(state.squawk, this.activeChannel);
    const { roster } = state.squawk;
    const entries = visibleChannelEntries(state.squawk, this.activeChannel);
    const sig = tabsSignature(entries, this.activeChannel, roster);
    if (sig !== this.lastTabsSig) {
      this.lastTabsSig = sig;
      this.tabs.render(entries, this.activeChannel, roster);
    }
    const messages = state.squawk.channels[this.activeChannel]?.messages ?? [];
    this.feed.update(this.activeChannel, messages, this.ctx.prefs().uncensoredChat);
    const typing = typingText(roster);
    writeText(this.typing.label, typing);
    writeClass(this.typing.bar, "is-empty", typing === "");
  }
}

/** Creates the Squawk panel (channel tabs + feed + typing indicator). */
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
