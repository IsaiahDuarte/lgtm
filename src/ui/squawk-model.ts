/** Pure, DOM-free Squawk presentation helpers: channel list, unread counts, message text, banners. */
import { CHARACTERS } from "../core/content/characters";
import { ACT1_SQUAWK_LINES } from "../core/content/dialogue";
import type { SquawkLineDef } from "../core/content/schemas";
import type {
  CharacterId,
  CharacterStatus,
  SquawkBanner,
  SquawkChannelId,
  SquawkDmChannelId,
  SquawkPublicChannelId,
  SquawkState,
  SquawkTemplateVars,
} from "../core/squawk-types";
import { formatBadge, formatDayClock, formatSquawkText } from "./format";

/** Public channels in sidebar order. */
export const PUBLIC_CHANNELS = [
  "general",
  "eng",
  "incidents",
  "deploys",
  "random",
  "ai-adoption",
] as const satisfies readonly SquawkPublicChannelId[];

/** Every cast/bot id, in DM sidebar order. */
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

/** Most recent messages rendered per channel. */
export const FEED_CAP = 40;

const DAY_SEC = 360;
const LINES_BY_ID = new Map<string, SquawkLineDef>(
  ACT1_SQUAWK_LINES.map((line) => [line.id, line]),
);
const BOT_ICONS: Readonly<Partial<Record<CharacterId, string>>> = {
  "deploy-bot": "rocket",
  pagerbell: "bell",
  "quill-bot": "quill",
  "standup-bot": "comment",
};
const MENTION_PATTERN = /@(?:you|player)\b/gi;

/** One sidebar row. */
export interface ChannelEntry {
  readonly id: SquawkChannelId;
  readonly label: string;
  readonly character: CharacterId | null;
  readonly unread: number;
  readonly mentions: number;
  /** Visible badge text (`3`, `99+`, empty). Mentions win over plain unread. */
  readonly badge: string;
  readonly isMention: boolean;
  /** Screen-reader suffix mirroring the badge (`, 3 unread`, `, 2 mentions`). */
  readonly srText: string;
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

/** Sidebar label: channel name without `#`, or the DM partner's name. */
export function channelLabel(channelId: SquawkChannelId): string {
  const character = dmCharacter(channelId);
  return character ? displayName(character) : channelId;
}

/** Title with glyph: `# eng` or `Dana Okafor`. */
export function channelTitle(channelId: SquawkChannelId): string {
  return dmCharacter(channelId) ? channelLabel(channelId) : `# ${channelId}`;
}

/** Ordered channel ids: public channels, then DMs present in state. */
export function channelIds(squawk: SquawkState): readonly SquawkChannelId[] {
  const dms = CHARACTER_IDS.map(dmChannelId).filter((id) => squawk.channels[id] !== undefined);
  return [...PUBLIC_CHANNELS, ...dms];
}

function pluralMention(count: number): string {
  return count === 1 ? "mention" : "mentions";
}

/** Sidebar rows with unread/mention badges. */
export function channelEntries(squawk: SquawkState): readonly ChannelEntry[] {
  return channelIds(squawk).map((id) => {
    const channel = squawk.channels[id];
    const unread = channel?.unreadCount ?? 0;
    const mentions = channel?.mentionCount ?? 0;
    const isMention = mentions > 0;
    const badge = formatBadge(isMention ? mentions : unread);
    const noun = isMention ? pluralMention(mentions) : "unread";
    return {
      id,
      label: channelLabel(id),
      character: dmCharacter(id),
      unread,
      mentions,
      badge,
      isMention,
      srText: badge ? `, ${badge} ${noun}` : "",
    };
  });
}

/** Total unread messages across every channel (tab/header badge). */
export function unreadTotal(squawk: SquawkState): number {
  return Object.values(squawk.channels).reduce((sum, channel) => sum + channel.unreadCount, 0);
}

/** Pane-head meta: `# eng · 5 unread` (total unread), or just the title. */
export function headerMetaText(channelId: SquawkChannelId, totalUnread: number): string {
  const badge = formatBadge(totalUnread);
  return badge ? `${channelTitle(channelId)} · ${badge} unread` : channelTitle(channelId);
}

/** Renders a dialogue line by id (masked unless uncensored); falls back to the raw id. */
export function lineText(
  lineId: string,
  vars: SquawkTemplateVars | undefined,
  uncensored: boolean,
): string {
  const line = LINES_BY_ID.get(lineId);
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

/** The banner to show in full plus how many peek cards sit behind it (urgent stacks only). */
export function selectTopBanner(banners: readonly SquawkBanner[]): {
  readonly top: SquawkBanner | null;
  readonly peeks: number;
} {
  const urgent = banners.filter((banner) => banner.priority === "urgent");
  const top = urgent.at(-1) ?? banners.at(-1) ?? null;
  const peeks = top?.priority === "urgent" ? Math.min(2, banners.length - 1) : 0;
  return { top, peeks };
}

/** Corner caption of a banner: `+47` for stacked counts, else `now`. */
export function bannerCountText(count: number): string {
  return count > 1 ? `+${String(count)}` : "now";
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
