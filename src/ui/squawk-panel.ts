/**
 * Squawk chat panel (`div.sq.sq-pane`): channel header + collapsible channel/DM sidebar +
 * incremental message feed + bottom-pinned typing indicator, plus the desk-clipped push/DM
 * `bannerElement` to attach inside `section.desk`. Guarded DOM writes only.
 */
import type { CharacterStatus, SquawkChannelId } from "../core/squawk-types";
import type { GameState } from "../core/state";
import { button, el, icon, srOnly, writeAttr, writeClass, writeHidden, writeText } from "./dom";
import { createSquawkBanners } from "./squawk-banners";
import type { SquawkBannersView } from "./squawk-banners";
import { createAvatar, createSquawkFeed, createSquawkLogo } from "./squawk-feed";
import type { SquawkFeedView } from "./squawk-feed";
import {
  channelEntries,
  channelTitle,
  headerMetaText,
  isBot,
  typingText,
  unreadTotal,
  workspaceName,
} from "./squawk-model";
import type { ChannelEntry } from "./squawk-model";
import type { UiContext, UiView } from "./view";

/** Optional hooks the composition root can pass (e.g. open mobile Squawk sheet on banner tap). */
export interface SquawkPanelCallbacks {
  readonly onOpenChannel?: (channelId: SquawkChannelId) => void;
}

/** Squawk panel contract: mount `element` in the Squawk pane and `bannerElement` inside `.desk`. */
export interface SquawkPanelView extends UiView {
  readonly bannerElement: HTMLDivElement;
  selectChannel(channelId: SquawkChannelId): void;
  getActiveChannel(): SquawkChannelId;
}

interface SidebarNodes {
  readonly nav: HTMLElement;
  readonly publicList: HTMLUListElement;
  readonly dmHeading: HTMLHeadingElement;
  readonly dmList: HTMLUListElement;
  readonly wsLabel: HTMLSpanElement;
}

interface HeaderNodes {
  readonly bar: HTMLDivElement;
  readonly title: HTMLHeadingElement;
  readonly meta: HTMLSpanElement;
  readonly toggleBtn: HTMLButtonElement;
}

function buildHeader(onToggleChannels: () => void): HeaderNodes {
  const bar = el("div", "sq-chan-head");
  const title = el("h3", "", "# general");
  const meta = el("span", "topic");
  const toggleBtn = button("icon-btn sq-ch-toggle");
  toggleBtn.setAttribute("aria-label", "Toggle channel list");
  toggleBtn.setAttribute("aria-expanded", "false");
  toggleBtn.append(icon("hash"));
  toggleBtn.addEventListener("click", onToggleChannels);
  bar.append(createSquawkLogo(20), title, meta, el("span", "spacer"), toggleBtn);
  return { bar, title, meta, toggleBtn };
}

function buildSidebar(): SidebarNodes {
  const nav = el("nav", "sq-side");
  nav.setAttribute("aria-label", "Channels");
  const ws = el("div", "sq-ws");
  const wsName = el("span", "ws-name");
  const wsLabel = el("span", "", "Bluefin");
  wsName.append(wsLabel, el("small", "", "Squawk"));
  ws.append(createSquawkLogo(24), wsName);
  const publicHeading = el("h4", "sq-sec", "Channels");
  const publicList = el("ul");
  const dmHeading = el("h4", "sq-sec", "Direct messages");
  const dmList = el("ul");
  nav.append(ws, publicHeading, publicList, dmHeading, dmList);
  return { nav, publicList, dmHeading, dmList, wsLabel };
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

function statusSuffix(status: CharacterStatus): string {
  if (status === "ooo") return ", away, out of office";
  if (status === "laid_off") return ", deactivated";
  if (status === "typing") return ", typing";
  return ", online";
}

function appendChannelLeading(
  row: HTMLButtonElement,
  entry: ChannelEntry,
  roster: Readonly<Record<string, CharacterStatus>>,
): string {
  if (entry.character === null) {
    row.append(icon("hash"));
    return entry.srText;
  }
  if (isBot(entry.character)) {
    row.append(createAvatar(entry.character, true));
    return `, bot${entry.srText}`;
  }
  const status = roster[entry.character] ?? "online";
  const isOnline = status === "online" || status === "typing";
  const presence = el("span", isOnline ? "presence on" : "presence");
  presence.setAttribute("aria-hidden", "true");
  row.append(presence);
  return `${statusSuffix(status)}${entry.srText}`;
}

function appendChannelTrailing(
  row: HTMLButtonElement,
  entry: ChannelEntry,
  roster: Readonly<Record<string, CharacterStatus>>,
): void {
  const who = entry.character;
  if (who !== null && isBot(who)) row.append(el("span", "bot-tag", "BOT"));
  else if (who !== null && roster[who] === "ooo") {
    const palm = el("span", "status emoji", "🌴");
    palm.setAttribute("aria-hidden", "true");
    row.append(palm, el("span", "away", "OOO"));
  } else if (who !== null && roster[who] === "laid_off") {
    row.append(el("span", "away", "Deactivated"));
  }
  if (!entry.badge) return;
  const badge = el("span", entry.isMention || who !== null ? "badge badge-accent" : "count");
  badge.setAttribute("aria-hidden", "true");
  if (entry.isMention) badge.append(icon("at"));
  badge.append(document.createTextNode(entry.badge));
  row.append(badge, srOnly(entry.srText));
}

function buildChannelRow(
  entry: ChannelEntry,
  activeChannel: SquawkChannelId,
  roster: Readonly<Record<string, CharacterStatus>>,
  onSelect: (channelId: SquawkChannelId) => void,
): HTMLLIElement {
  const item = el("li");
  const row = button(entry.unread > 0 ? "ch unread" : "ch");
  if (entry.id === activeChannel) row.setAttribute("aria-current", "page");
  const ariaSuffix = appendChannelLeading(row, entry, roster);
  row.append(el("span", "name", entry.label));
  appendChannelTrailing(row, entry, roster);
  row.setAttribute("aria-label", `${entry.label}${ariaSuffix}`);
  row.addEventListener("click", () => {
    onSelect(entry.id);
  });
  item.append(row);
  return item;
}

function sidebarSignature(
  entries: readonly ChannelEntry[],
  active: SquawkChannelId,
  roster: Readonly<Record<string, CharacterStatus>>,
): string {
  const rows = entries
    .map((e) => {
      const st = e.character ? (roster[e.character] ?? "") : "";
      return `${e.id}:${String(e.unread)}:${String(e.mentions)}:${st}`;
    })
    .join("|");
  return `${active}#${rows}`;
}

class SquawkPanelController {
  readonly element = el("div", "sq sq-pane");
  readonly banners: SquawkBannersView;
  private readonly header: HeaderNodes;
  private readonly sidebar: SidebarNodes;
  private readonly feed: SquawkFeedView = createSquawkFeed();
  private readonly typing = buildTypingBar();
  private activeChannel: SquawkChannelId = "general";
  private channelsOpen = false;
  private lastState: GameState | null = null;
  private lastSidebarSig = "";

  constructor(
    private readonly ctx: UiContext,
    private readonly callbacks: SquawkPanelCallbacks,
  ) {
    this.header = buildHeader(() => {
      this.channelsOpen = !this.channelsOpen;
      this.syncChannelsDrawer();
    });
    this.sidebar = buildSidebar();
    this.banners = createSquawkBanners(ctx, {
      onOpenChannel: (channelId) => {
        this.selectChannel(channelId);
        this.callbacks.onOpenChannel?.(channelId);
      },
    });
    const body = el("div", "sq-pane-body");
    body.append(this.sidebar.nav, this.feed.element);
    this.element.append(this.header.bar, body, this.typing.bar);
    this.syncChannelsDrawer();
  }

  selectChannel(channelId: SquawkChannelId): void {
    this.activeChannel = channelId;
    this.channelsOpen = false;
    this.syncChannelsDrawer();
    this.ctx.dispatch({ type: "SquawkMarkChannelRead", channelId });
    if (this.lastState) this.render(this.lastState);
  }

  getActiveChannel(): SquawkChannelId {
    return this.activeChannel;
  }

  update(state: GameState): void {
    this.lastState = state;
    this.render(state);
    this.banners.update(state);
  }

  destroy(): void {
    this.feed.clear();
    this.banners.destroy();
    this.element.remove();
  }

  private syncChannelsDrawer(): void {
    writeAttr(this.element, "data-channels-open", this.channelsOpen ? "true" : null);
    writeAttr(this.header.toggleBtn, "aria-expanded", String(this.channelsOpen));
    writeHidden(this.sidebar.nav, !this.channelsOpen);
  }

  private render(state: GameState): void {
    const total = unreadTotal(state.squawk);
    writeText(this.header.title, channelTitle(this.activeChannel));
    writeText(this.header.meta, headerMetaText(total));
    writeText(this.sidebar.wsLabel, workspaceName(state.clock.act));

    const entries = channelEntries(state.squawk);
    const sig = sidebarSignature(entries, this.activeChannel, state.squawk.roster);
    if (sig !== this.lastSidebarSig) {
      this.lastSidebarSig = sig;
      this.rebuildSidebar(entries, state.squawk.roster);
    }

    const messages = state.squawk.channels[this.activeChannel]?.messages ?? [];
    this.feed.update(this.activeChannel, messages, this.ctx.prefs().uncensoredChat);

    const typing = typingText(state.squawk.roster);
    writeText(this.typing.label, typing);
    writeClass(this.typing.bar, "is-empty", typing === "");
  }

  private rebuildSidebar(
    entries: readonly ChannelEntry[],
    roster: Readonly<Record<string, CharacterStatus>>,
  ): void {
    const publicRows: HTMLLIElement[] = [];
    const dmRows: HTMLLIElement[] = [];
    for (const entry of entries) {
      const row = buildChannelRow(entry, this.activeChannel, roster, (id) => {
        this.selectChannel(id);
      });
      if (entry.character === null) publicRows.push(row);
      else dmRows.push(row);
    }
    this.sidebar.publicList.replaceChildren(...publicRows);
    this.sidebar.dmList.replaceChildren(...dmRows);
    writeHidden(this.sidebar.dmHeading, dmRows.length === 0);
    writeHidden(this.sidebar.dmList, dmRows.length === 0);
  }
}

/** Creates the Squawk panel + desk-clipped banner zone. */
export function createSquawkPanel(
  ctx: UiContext,
  callbacks: SquawkPanelCallbacks = {},
): SquawkPanelView {
  const controller = new SquawkPanelController(ctx, callbacks);
  return {
    element: controller.element,
    bannerElement: controller.banners.element,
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
