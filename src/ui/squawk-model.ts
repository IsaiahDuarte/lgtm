/** Pure, DOM-free Squawk presentation helpers: unified stream, origin pills, unread counts, text. */
import { CHARACTERS } from "../core/content/characters";
import { getSquawkLineDef } from "../core/content/catalog";
import type {
  CharacterId,
  CharacterStatus,
  SquawkBanner,
  SquawkChannelId,
  SquawkDmChannelId,
  SquawkMessage,
  SquawkPublicChannelId,
  SquawkState,
  SquawkTemplateVars,
} from "../core/squawk-types";
import { formatDayClock, formatSquawkText } from "./format";

/** Public channels in deterministic order. */
export const PUBLIC_CHANNELS = [
  "general",
  "eng",
  "incidents",
  "deploys",
  "random",
  "ai-adoption",
] as const satisfies readonly SquawkPublicChannelId[];

/** Every cast/bot id, in roster order. */
export const CHARACTER_IDS = [
  "dana",
  "priya",
  "marcus",
  "theo",
  "quill",
  "deploy-bot",
  "pagerbell",
  "quill-bot",
  "standup-bot",
  "player",
] as const satisfies readonly CharacterId[];

/** Most recent messages rendered in the unified stream. */
export const FEED_CAP = 40;
const DAY_SEC = 360;
const BOT_ICONS: Readonly<Partial<Record<CharacterId, string>>> = {
  "deploy-bot": "rocket",
  pagerbell: "bell",
  "quill-bot": "quill",
  "standup-bot": "comment",
};
const MENTION_PATTERN = /@(?:you|player)\b/gi;
const TRAILING_DIGITS = /(\d+)$/;

export type SquawkStreamFilter = "all" | "unread" | "decisions";
export type OriginTone = "dm" | "incidents" | "deploys" | "default";

/** One chronological entry in the unified Squawk stream. */
export interface UnifiedSquawkMessage {
  readonly message: SquawkMessage;
  readonly channelId: SquawkChannelId;
  readonly originLabel: string;
  readonly originTone: OriginTone;
  readonly isUnread: boolean;
  readonly isDecision: boolean;
}

/** A slice of message text, flagged when it is an @-mention of the player. */
export interface TextSegment {
  readonly text: string;
  readonly mention: boolean;
}

/** Feed patch plan: drop `dropHead` oldest rendered nodes and append `append`, or rebuild all. */
export type FeedPlan =
  | { readonly kind: "rebuild" }
  | { readonly kind: "patch"; readonly dropHead: number; readonly append: readonly string[] };

/** DM channel id for a character. */
export function dmChannelId(id: CharacterId): SquawkDmChannelId {
  return `dm:${id}`;
}

/** Character behind a DM channel, or null for public channels. */
export function dmCharacter(channelId: SquawkChannelId): CharacterId | null {
  return CHARACTER_IDS.find((id) => dmChannelId(id) === channelId) ?? null;
}

/** Display name from the cast sheet. */
export function displayName(id: CharacterId): string {
  return CHARACTERS[id].displayName;
}

/** True for the four Squawk bots (they get an icon avatar and a BOT tag). */
export function isBot(id: CharacterId): boolean {
  return BOT_ICONS[id] !== undefined;
}

/** Sprite icon id for an avatar (bots and Quill), or empty for initials. */
export function avatarIcon(id: CharacterId): string {
  if (id === "quill") return "sparkle";
  return BOT_ICONS[id] ?? "";
}

/** `[data-who]` value driving avatar colour. */
export function avatarWho(id: CharacterId): string {
  return id === "player" ? "you" : id;
}

/** Avatar initial (`D` for Dana). */
export function avatarInitial(id: CharacterId): string {
  return displayName(id).charAt(0).toUpperCase();
}

/** Channel label without `#`, or the DM partner's full name. */
export function channelLabel(channelId: SquawkChannelId): string {
  const character = dmCharacter(channelId);
  return character ? displayName(character) : channelId;
}

/** Compact origin pill label for unified stream messages (`#deploys`, `#incidents`, `DM · Priya`). */
export function originPillLabel(channelId: SquawkChannelId): string {
  const character = dmCharacter(channelId);
  if (character === null) return `#${channelId}`;
  const first = displayName(character).split(" ")[0] ?? displayName(character);
  return `DM · ${first}`;
}

/** Origin pill tone for subtle channel differentiation without loud bars. */
export function originPillTone(channelId: SquawkChannelId): OriginTone {
  if (dmCharacter(channelId) !== null) return "dm";
  if (channelId === "incidents") return "incidents";
  if (channelId === "deploys") return "deploys";
  return "default";
}

/** Ordered channel ids: public channels, then DMs present in state. */
export function channelIds(squawk: SquawkState): readonly SquawkChannelId[] {
  const dms = CHARACTER_IDS.map(dmChannelId).filter((id) => squawk.channels[id] !== undefined);
  return [...PUBLIC_CHANNELS, ...dms];
}

/** Keeps an optional channel id valid (falls back to `#general` after slot switch/reset). */
export function clampActiveChannel(squawk: SquawkState, active: SquawkChannelId): SquawkChannelId {
  return squawk.channels[active] !== undefined ? active : "general";
}

function messageSeq(id: string): number {
  const match = TRAILING_DIGITS.exec(id);
  return match?.[1] ? Number.parseInt(match[1], 10) : 0;
}

/**
 * Merges every public channel and DM into one chronological unified stream, tagged with origin
 * pills and unread flags. Applies `filter` (`all`, `unread`, or `decisions`) and caps to FEED_CAP.
 */
export function buildUnifiedMessages(
  squawk: SquawkState,
  filter: SquawkStreamFilter = "all",
): readonly UnifiedSquawkMessage[] {
  const unified: UnifiedSquawkMessage[] = [];
  for (const channelId of channelIds(squawk)) {
    const channel = squawk.channels[channelId];
    if (!channel || channel.messages.length === 0) continue;
    const len = channel.messages.length;
    const unreadStart = Math.max(0, len - Math.min(len, channel.unreadCount));
    const originLabel = originPillLabel(channelId);
    const originTone = originPillTone(channelId);
    for (let i = 0; i < len; i += 1) {
      const message = channel.messages[i];
      if (!message) continue;
      const isUnread = i >= unreadStart;
      const isDecision = getSquawkLineDef(message.lineId)?.decision !== undefined;
      if (filter === "unread" && !isUnread) continue;
      if (filter === "decisions" && !isDecision) continue;
      unified.push({ message, channelId, originLabel, originTone, isUnread, isDecision });
    }
  }
  unified.sort((a, b) => {
    const timeDiff = a.message.createdAtSec - b.message.createdAtSec;
    if (timeDiff !== 0) return timeDiff;
    const seqDiff = messageSeq(a.message.id) - messageSeq(b.message.id);
    return seqDiff !== 0 ? seqDiff : a.message.id.localeCompare(b.message.id);
  });
  return unified.slice(-FEED_CAP);
}

/** Total unread messages across every channel (tab/header badge + Unread filter chip). */
export function unreadTotal(squawk: SquawkState): number {
  return Object.values(squawk.channels).reduce((sum, channel) => sum + channel.unreadCount, 0);
}

/** Pending actionable DM decisions count (0 or 1). */
export function pendingDecisionCount(squawk: SquawkState): number {
  return squawk.pendingDmDecision !== null ? 1 : 0;
}

/** Squawk workspace name: Bluefin Insurance through Act 2, Sprout after the Act 3 job hop. */
export function workspaceName(act: number): string {
  return act >= 3 ? "Sprout" : "Bluefin";
}

/** Renders a dialogue line by id (masked unless uncensored); falls back to the raw id. */
export function lineText(
  lineId: string,
  vars: SquawkTemplateVars | undefined,
  uncensored: boolean,
): string {
  const line = getSquawkLineDef(lineId);
  return line ? formatSquawkText(line, vars, uncensored) : lineId;
}

/** Splits text around `@you` / `@player` mentions. */
export function splitMentions(text: string): readonly TextSegment[] {
  const segments: TextSegment[] = [];
  let cursor = 0;
  for (const match of text.matchAll(MENTION_PATTERN)) {
    const start = match.index;
    if (start > cursor) segments.push({ text: text.slice(cursor, start), mention: false });
    segments.push({ text: match[0], mention: true });
    cursor = start + match[0].length;
  }
  if (cursor < text.length || segments.length === 0) {
    segments.push({ text: text.slice(cursor), mention: false });
  }
  return segments;
}

/** True when the text @-mentions the player. */
export function isMentionText(text: string): boolean {
  return splitMentions(text).some((segment) => segment.mention);
}

/** Alert styling for pagerbell-style lines. */
export function alertKind(text: string): "firing" | "resolved" | null {
  if (text.includes("[FIRING]")) return "firing";
  if (text.includes("[RESOLVED]")) return "resolved";
  return null;
}

/** In-game clock label for a message timestamp. */
export function messageClock(createdAtSec: number): string {
  return formatDayClock(createdAtSec % DAY_SEC);
}

/** Reaction chips with a positive count, in authored order. */
export function reactionEntries(
  reactions: Readonly<Record<string, number>>,
): readonly (readonly [string, number])[] {
  return Object.entries(reactions).filter(([, count]) => count > 0);
}

/** Accessible name of a reaction chip (`4 🚀 reactions, including yours`). */
export function reactionLabel(emoji: string, count: number, mine: boolean): string {
  const noun = count === 1 ? "reaction" : "reactions";
  return `${String(count)} ${emoji} ${noun}${mine ? ", including yours" : ""}`;
}

/** Plans an append-only feed update when the new id list continues the rendered one. */
export function planFeedDiff(previous: readonly string[], next: readonly string[]): FeedPlan {
  if (previous.length === 0) return { kind: "patch", dropHead: 0, append: next };
  const first = next[0];
  const dropHead = first === undefined ? -1 : previous.indexOf(first);
  if (dropHead === -1) return { kind: "rebuild" };
  const overlap = previous.length - dropHead;
  if (overlap > next.length) return { kind: "rebuild" };
  for (let index = 0; index < overlap; index += 1) {
    if (previous[dropHead + index] !== next[index]) return { kind: "rebuild" };
  }
  return { kind: "patch", dropHead, append: next.slice(overlap) };
}

/** Typing indicator text from the roster (player excluded). */
export function typingText(roster: Readonly<Record<CharacterId, CharacterStatus>>): string {
  const names = CHARACTER_IDS.filter((id) => id !== "player" && roster[id] === "typing").map(
    (id) => displayName(id).split(" ")[0] ?? id,
  );
  if (names.length === 0) return "";
  if (names.length === 1) return `${names[0] ?? ""} is typing…`;
  if (names.length === 2) return `${names[0] ?? ""} and ${names[1] ?? ""} are typing…`;
  return "Several people are typing…";
}

/** Meta channel label for banners: `#general`, or `DM`. */
export function bannerChannelText(channelId: SquawkChannelId): string {
  return dmCharacter(channelId) ? "DM" : `#${channelId}`;
}

/** Accessible name of a push banner. */
export function bannerLabel(banner: SquawkBanner, text: string): string {
  const who = displayName(banner.sender);
  const where = channelLabel(banner.channelId);
  if (banner.priority === "urgent") {
    const more = banner.count > 1 ? ` ${String(banner.count)} new messages in ${where}.` : "";
    return `${who} in ${where}: ${text}.${more} Tap to open.`;
  }
  return `Squawk notification from ${who} in ${where}: ${text}. Tap to open.`;
}
