/**
 * Main-screen one-line Squawk Comedy Ticker (`button.sq-ticker`, editor slot `ticker`, spec §1.6):
 * `(D) Dana · #general  LGTM isn't a code review, it's a prayer…  ›`. Hidden until the first
 * ticket ever ships; afterwards the row is reserved for good, so it never jumps. A new pick from
 * `ticker-model.ts` crossfades in as `fresh` for 5 s, then settles to `idle` (the last line in a
 * quiet tone). Tapping opens that channel. `aria-live` stays off on purpose (the announcer already
 * reads urgent Squawk). Every write is guarded, so idle frames touch nothing.
 */
import type { SquawkChannelId } from "../core/squawk-types";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeHidden } from "./dom";
import { appendEmojiText } from "./reaction-icons";
import { createAvatar } from "./squawk-feed";
import { bannerChannelText, displayName, lineText } from "./squawk-model";
import {
  advanceTicker,
  INITIAL_TICKER_CURSOR,
  isTickerRevealed,
  latestTickerLine,
  TICKER_FRESH_MS,
  tickerAriaLabel,
} from "./ticker-model";
import type { TickerCursor, TickerLine } from "./ticker-model";
import type { UiContext, UiView } from "./view";

interface TickerNodes {
  readonly root: HTMLButtonElement;
  readonly avatar: HTMLSpanElement;
  readonly body: HTMLSpanElement;
  readonly who: HTMLSpanElement;
  readonly channel: HTMLSpanElement;
  readonly msg: HTMLSpanElement;
}

function buildTicker(): TickerNodes {
  const root = button("sq-ticker hit");
  root.hidden = true;
  root.dataset["state"] = "idle";
  const dot = el("i", "sq-ticker-dot");
  dot.setAttribute("aria-hidden", "true");
  const avatar = el("span", "sq-ticker-av");
  const who = el("span", "sq-ticker-who");
  const channel = el("span", "sq-ticker-ch");
  const msg = el("span", "sq-ticker-msg");
  const body = el("span", "sq-ticker-body");
  body.setAttribute("aria-hidden", "true");
  body.append(who, channel, msg);
  root.append(dot, avatar, body, icon("chev", "icon-xs sq-ticker-chev"));
  return { root, avatar, body, who, channel, msg };
}

class SquawkTicker {
  readonly nodes = buildTicker();
  private cursor: TickerCursor = INITIAL_TICKER_CURSOR;
  private line: TickerLine | null = null;
  private renderedKey = "";
  private seq = 0;
  private freshTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly ctx: UiContext,
    onOpenChannel: (channelId: SquawkChannelId) => void,
  ) {
    this.nodes.root.addEventListener("click", () => {
      if (this.line !== null) onOpenChannel(this.line.channelId);
    });
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    const revealed = isTickerRevealed(state);
    writeHidden(this.nodes.root, !revealed);
    if (!revealed) return;
    const step = advanceTicker(state, events, this.cursor);
    this.cursor = step.cursor;
    if (step.fresh !== null) this.showFresh(step.fresh);
    else this.line ??= latestTickerLine(state);
    this.render();
  }

  destroy(): void {
    clearTimeout(this.freshTimer);
    this.nodes.root.remove();
  }

  private showFresh(line: TickerLine): void {
    this.line = line;
    this.seq += 1;
    writeAttr(this.nodes.root, "data-state", "fresh");
    writeAttr(this.nodes.body, "data-seq", this.seq % 2 === 0 ? "a" : "b");
    clearTimeout(this.freshTimer);
    this.freshTimer = setTimeout(() => {
      writeAttr(this.nodes.root, "data-state", "idle");
    }, TICKER_FRESH_MS);
  }

  /** Rebuilds the line's text only when the message (or the Uncensored pref) changed. */
  private render(): void {
    const { line } = this;
    if (line === null) return;
    const uncensored = this.ctx.prefs().uncensoredChat;
    const key = `${line.message.id}:${uncensored ? "u" : "c"}`;
    if (key === this.renderedKey) return;
    this.renderedKey = key;
    const { sender, lineId, vars } = line.message;
    const text = lineText(lineId, vars, uncensored);
    const who = displayName(sender);
    this.nodes.avatar.replaceChildren(createAvatar(sender, true));
    this.nodes.who.textContent = who;
    this.nodes.channel.textContent = bannerChannelText(line.channelId);
    this.nodes.msg.replaceChildren();
    appendEmojiText(this.nodes.msg, text);
    writeAttr(this.nodes.root, "aria-label", tickerAriaLabel(who, line.channelId, text));
  }
}

/** Creates the Squawk Ticker; 3A mounts `element` in `EditorSlots.ticker`. */
export function createSquawkTicker(
  ctx: UiContext,
  onOpenChannel: (channelId: SquawkChannelId) => void,
): UiView {
  const ticker = new SquawkTicker(ctx, onOpenChannel);
  return {
    element: ticker.nodes.root,
    update: (state, events) => {
      ticker.update(state, events);
    },
    destroy: () => {
      ticker.destroy();
    },
  };
}
