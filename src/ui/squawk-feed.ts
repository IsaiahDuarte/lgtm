/**
 * Squawk message feed (`ol.feed`) plus shared avatar and Squawk parrot mark builders.
 * Uses `planFeedDiff` so appending messages never rebuilds existing nodes; local reaction toggles
 * are purely presentational (reactions are cosmetic).
 */
import type { CharacterId, SquawkChannelId, SquawkMessage } from "../core/squawk-types";
import { button, el, icon, writeAttr, writeClass, writeText } from "./dom";
import {
  FEED_CAP,
  alertKind,
  avatarIcon,
  avatarInitial,
  avatarWho,
  displayName,
  isBot,
  isMentionText,
  lineText,
  messageClock,
  planFeedDiff,
  reactionEntries,
  reactionLabel,
  splitMentions,
} from "./squawk-model";

const SVG_NS = "http://www.w3.org/2000/svg";
const SCROLL_STICKY_PX = 48;
const GRAWLIX_PATTERN = /\b[a-z]\*{2,}/gi;

/** Incremental message feed view inside Squawk. */
export interface SquawkFeedView {
  readonly element: HTMLOListElement;
  update(channelId: SquawkChannelId, messages: readonly SquawkMessage[], uncensored: boolean): void;
  clear(): void;
}

function svgPart<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Readonly<Record<string, string | number>>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

/** Creates the Squawk parrot brand mark SVG (matches design/squawk.html). */
export function createSquawkLogo(sizePx: number, extraClass = ""): SVGSVGElement {
  const cls = extraClass ? `sq-logo ${extraClass}` : "sq-logo";
  const svg = svgPart("svg", {
    class: cls,
    width: sizePx,
    height: sizePx,
    viewBox: "0 0 24 24",
    "aria-hidden": "true",
  });
  svg.append(
    svgPart("rect", { width: 24, height: 24, rx: 6, fill: "var(--sq-brand)" }),
    svgPart("path", {
      d: "M6 8.75A2.75 2.75 0 0 1 8.75 6h5.5A2.75 2.75 0 0 1 17 8.75v3.5A2.75 2.75 0 0 1 14.25 15H11l-3.25 2.75V15A2.75 2.75 0 0 1 6 12.25z",
      fill: "var(--sq-brand-ink)",
    }),
    svgPart("path", { d: "M15.5 9.25l3.75 1.25-3.75 1.25z", fill: "var(--sq-beak)" }),
    svgPart("circle", { cx: 10.25, cy: 10.25, r: 1.1, fill: "var(--sq-brand)" }),
  );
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
    parent.append(document.createTextNode(text));
    return;
  }
  let cursor = 0;
  for (const match of text.matchAll(GRAWLIX_PATTERN)) {
    const start = match.index;
    if (start > cursor) parent.append(document.createTextNode(text.slice(cursor, start)));
    const masked = el("span", "grawlix", match[0]);
    masked.title = "Uncensored is off";
    parent.append(masked);
    cursor = start + match[0].length;
  }
  if (cursor < text.length || cursor === 0) {
    parent.append(document.createTextNode(text.slice(cursor)));
  }
}

function buildMessageBody(text: string, uncensored: boolean): HTMLParagraphElement {
  const body = el("p", "msg-body");
  const alert = alertKind(text);
  if (alert !== null) {
    const line = el("span", `alert-line ${alert}`);
    line.append(document.createTextNode(text));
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
  const emojiNode = el("span", "emoji", emoji);
  emojiNode.setAttribute("aria-hidden", "true");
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
  message: SquawkMessage,
  uncensored: boolean,
  myReactions: Set<string>,
): HTMLLIElement {
  const text = lineText(message.lineId, message.vars, uncensored);
  const item = el("li", isMentionText(text) ? "msg mention" : "msg");
  const content = el("div");
  const head = el("p", "msg-head");
  head.append(el("span", "who", displayName(message.sender)));
  if (isBot(message.sender)) head.append(el("span", "bot-tag", "BOT"));
  head.append(el("time", "", messageClock(message.createdAtSec)));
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
  item.append(createAvatar(message.sender), content);
  return item;
}

function isNearBottom(node: HTMLElement): boolean {
  return node.scrollHeight - node.scrollTop - node.clientHeight <= SCROLL_STICKY_PX;
}

/** Creates an incremental Squawk message feed list (`ol.feed`). */
export function createSquawkFeed(): SquawkFeedView {
  const element = el("ol", "feed");
  const myReactions = new Set<string>();
  let renderedIds: readonly string[] = [];
  let lastChannel: SquawkChannelId | null = null;
  let lastUncensored: boolean | null = null;

  return {
    element,
    update(channelId, messages, uncensored) {
      const recent = messages.slice(-FEED_CAP);
      const nextIds = recent.map((msg) => msg.id);
      const reset = channelId !== lastChannel || uncensored !== lastUncensored;
      const plan = reset ? { kind: "rebuild" as const } : planFeedDiff(renderedIds, nextIds);
      if (plan.kind === "patch" && plan.dropHead === 0 && plan.append.length === 0) return;

      const shouldStick = reset || isNearBottom(element);
      if (plan.kind === "rebuild") {
        element.replaceChildren(
          ...recent.map((msg) => buildMessageItem(msg, uncensored, myReactions)),
        );
      } else {
        for (let i = 0; i < plan.dropHead; i += 1) element.firstElementChild?.remove();
        const byId = new Map(recent.map((msg) => [msg.id, msg]));
        for (const id of plan.append) {
          const msg = byId.get(id);
          if (msg) element.append(buildMessageItem(msg, uncensored, myReactions));
        }
      }
      renderedIds = nextIds;
      lastChannel = channelId;
      lastUncensored = uncensored;
      if (shouldStick) element.scrollTop = element.scrollHeight;
    },
    clear() {
      element.replaceChildren();
      renderedIds = [];
      myReactions.clear();
    },
  };
}
