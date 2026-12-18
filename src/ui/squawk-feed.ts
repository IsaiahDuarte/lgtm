/**
 * Unified Squawk message feed (`ol.feed`) plus shared avatar and Squawk parrot mark builders.
 * Every message wears an origin pill (`#deploys`, `DM · Priya`) and an unread indicator. The feed
 * is unread-first (newest on top) and keyed by message id: existing nodes are reused and only
 * reordered, so cosmetic reaction toggles survive, and fresh unread messages scroll it to the top.
 */
import type { CharacterId } from "../core/squawk-types";
import { button, el, icon, srOnly, writeAttr, writeClass, writeHidden, writeText } from "./dom";
import { appendEmojiText, renderReactionGlyph } from "./reaction-icons";
import type { UnifiedSquawkMessage } from "./squawk-model";
import {
  alertKind,
  avatarIcon,
  avatarInitial,
  avatarWho,
  displayName,
  isBot,
  isMentionText,
  lineText,
  messageClock,
  reactionEntries,
  reactionLabel,
  splitMentions,
} from "./squawk-model";
import { hasFreshUnread, sameIdOrder } from "./squawk-session";

const SVG_NS = "http://www.w3.org/2000/svg";
const GRAWLIX_PATTERN = /\b[a-z]\*{2,}/gi;

interface RenderedMsgNodes {
  readonly li: HTMLLIElement;
  readonly unreadDot: HTMLSpanElement;
  readonly unreadSr: HTMLSpanElement;
}

/** Incremental unified message feed view inside Squawk. */
export interface SquawkFeedView {
  readonly element: HTMLOListElement;
  update(items: readonly UnifiedSquawkMessage[], filterKey: string, uncensored: boolean): void;
  clear(): void;
}

/** Squawk parrot brand mark (matches design/squawk.html); the artwork is `#i-sq-logo` in the sprite. */
export function createSquawkLogo(sizePx: number, extraClass = ""): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", extraClass ? `sq-logo ${extraClass}` : "sq-logo");
  svg.setAttribute("width", String(sizePx));
  svg.setAttribute("height", String(sizePx));
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG_NS, "use");
  use.setAttribute("href", "#i-sq-logo");
  svg.append(use);
  return svg;
}

/** Creates a character or bot avatar badge (`.av` / `.av.sm`). */
export function createAvatar(id: CharacterId, small = false): HTMLSpanElement {
  const node = el("span", small ? "av sm" : "av");
  node.dataset["who"] = avatarWho(id);
  node.setAttribute("aria-hidden", "true");
  const iconId = avatarIcon(id);
  if (iconId) node.append(icon(iconId));
  else node.textContent = avatarInitial(id);
  return node;
}

function appendTextWithGrawlix(parent: HTMLElement, text: string, uncensored: boolean): void {
  if (uncensored) {
    appendEmojiText(parent, text);
    return;
  }
  let cursor = 0;
  for (const match of text.matchAll(GRAWLIX_PATTERN)) {
    const start = match.index;
    if (start > cursor) appendEmojiText(parent, text.slice(cursor, start));
    const masked = el("span", "grawlix", match[0]);
    masked.title = "Uncensored is off";
    parent.append(masked);
    cursor = start + match[0].length;
  }
  if (cursor < text.length || cursor === 0) {
    appendEmojiText(parent, text.slice(cursor));
  }
}

function buildMessageBody(text: string, uncensored: boolean): HTMLParagraphElement {
  const body = el("p", "msg-body");
  const alert = alertKind(text);
  if (alert !== null) {
    const line = el("span", `alert-line ${alert}`);
    appendEmojiText(line, text);
    body.append(line);
    return body;
  }
  for (const segment of splitMentions(text)) {
    if (segment.mention) body.append(el("span", "at", segment.text));
    else appendTextWithGrawlix(body, segment.text, uncensored);
  }
  return body;
}

function buildReactionChip(
  emoji: string,
  baseCount: number,
  mine: boolean,
  onToggle: () => void,
): HTMLButtonElement {
  const count = baseCount + (mine ? 1 : 0);
  const chip = button(mine ? "react mine" : "react");
  chip.setAttribute("aria-pressed", String(mine));
  chip.setAttribute("aria-label", reactionLabel(emoji, count, mine));
  const emojiNode = renderReactionGlyph(emoji);
  const countNode = el("span", "num", String(count));
  chip.append(emojiNode, countNode);
  chip.addEventListener("click", () => {
    onToggle();
    const nextMine = chip.getAttribute("aria-pressed") !== "true";
    const nextCount = baseCount + (nextMine ? 1 : 0);
    writeClass(chip, "mine", nextMine);
    writeAttr(chip, "aria-pressed", String(nextMine));
    writeAttr(chip, "aria-label", reactionLabel(emoji, nextCount, nextMine));
    writeText(countNode, String(nextCount));
  });
  return chip;
}

function buildMessageItem(
  entry: UnifiedSquawkMessage,
  uncensored: boolean,
  myReactions: Set<string>,
): RenderedMsgNodes {
  const { message } = entry;
  const text = lineText(message.lineId, message.vars, uncensored);
  const classes = ["msg"];
  if (isMentionText(text)) classes.push("mention");
  if (entry.isUnread) classes.push("is-unread");
  const li = el("li", classes.join(" "));
  const content = el("div", "msg-content");
  const head = el("p", "msg-head");
  const unreadDot = el("span", "msg-unread-dot");
  unreadDot.setAttribute("aria-hidden", "true");
  unreadDot.hidden = !entry.isUnread;
  const unreadSr = srOnly(entry.isUnread ? "Unread. " : "");
  const origin = el("span", "msg-origin", entry.originLabel);
  origin.dataset["tone"] = entry.originTone;
  head.append(unreadDot, unreadSr, el("span", "who", displayName(message.sender)));
  if (isBot(message.sender)) head.append(el("span", "bot-tag", "BOT"));
  head.append(origin, el("time", "", messageClock(message.createdAtSec)));
  content.append(head, buildMessageBody(text, uncensored));

  const entries = reactionEntries(message.reactions);
  if (entries.length > 0) {
    const reacts = el("div", "reacts");
    for (const [emoji, count] of entries) {
      const key = `${message.id}:${emoji}`;
      reacts.append(
        buildReactionChip(emoji, count, myReactions.has(key), () => {
          if (myReactions.has(key)) myReactions.delete(key);
          else myReactions.add(key);
        }),
      );
    }
    content.append(reacts);
  }
  li.append(createAvatar(message.sender), content);
  return { li, unreadDot, unreadSr };
}

function syncUnreadStates(
  items: readonly UnifiedSquawkMessage[],
  nodesById: ReadonlyMap<string, RenderedMsgNodes>,
): void {
  for (const item of items) {
    const rendered = nodesById.get(item.message.id);
    if (!rendered) continue;
    writeClass(rendered.li, "is-unread", item.isUnread);
    writeHidden(rendered.unreadDot, !item.isUnread);
    writeText(rendered.unreadSr, item.isUnread ? "Unread. " : "");
  }
}

function reconcileFeed(
  element: HTMLOListElement,
  items: readonly UnifiedSquawkMessage[],
  uncensored: boolean,
  myReactions: Set<string>,
  nodesById: Map<string, RenderedMsgNodes>,
): void {
  const keep = new Set(items.map((entry) => entry.message.id));
  for (const id of [...nodesById.keys()]) {
    if (!keep.has(id)) nodesById.delete(id);
  }
  const ordered = items.map((entry) => {
    const existing = nodesById.get(entry.message.id);
    if (existing) return existing.li;
    const rendered = buildMessageItem(entry, uncensored, myReactions);
    nodesById.set(entry.message.id, rendered);
    return rendered.li;
  });
  element.replaceChildren(...ordered);
}

/** Creates an incremental unified Squawk message feed list (`ol.feed`). */
export function createSquawkFeed(): SquawkFeedView {
  const element = el("ol", "feed");
  element.setAttribute("aria-label", "Squawk messages");
  const myReactions = new Set<string>();
  const nodesById = new Map<string, RenderedMsgNodes>();
  let renderedIds: readonly string[] = [];
  let lastFilter: string | null = null;
  let lastUncensored: boolean | null = null;

  return {
    element,
    update(items, filterKey, uncensored) {
      const nextIds = items.map((entry) => entry.message.id);
      const reset = filterKey !== lastFilter || uncensored !== lastUncensored;
      if (reset) nodesById.clear();
      const fresh = reset || hasFreshUnread(renderedIds, items);
      if (reset || !sameIdOrder(renderedIds, nextIds)) {
        reconcileFeed(element, items, uncensored, myReactions, nodesById);
      }
      syncUnreadStates(items, nodesById);
      renderedIds = nextIds;
      lastFilter = filterKey;
      lastUncensored = uncensored;
      if (fresh) element.scrollTop = 0;
    },
    clear() {
      element.replaceChildren();
      nodesById.clear();
      renderedIds = [];
      myReactions.clear();
    },
  };
}
