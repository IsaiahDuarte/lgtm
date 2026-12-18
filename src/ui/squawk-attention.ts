/** Squawk badge discipline: a number only for things that need the player; a dot for chatter. */
import type { SquawkChannelState, SquawkState } from "../core/squawk-types";
import {
  channelIds,
  isMentionText,
  lineText,
  pendingDecisionCount,
  unreadTotal,
} from "./squawk-model";

/**
 * Unread @you mentions in one channel. Core's `mentionCount` also counts urgent pages (kept) and
 * EVERY DM line (ignored: friendly DMs are chatter; a DM decision is counted on its own).
 */
function unreadMentions(channelId: string, channel: SquawkChannelState): number {
  const { messages, unreadCount } = channel;
  let count = 0;
  for (let i = Math.max(0, messages.length - unreadCount); i < messages.length; i += 1) {
    const message = messages[i];
    if (message && isMentionText(lineText(message.lineId, message.vars, false))) count += 1;
  }
  return channelId.startsWith("dm:") ? count : Math.max(count, channel.mentionCount);
}

/**
 * Numeric Squawk badge: ONLY the active DM decision plus unread direct @-mentions. Ambient chatter
 * (including friendly DMs) never counts — it shows a quiet dot instead.
 */
export function attentionCount(squawk: SquawkState): number {
  let count = pendingDecisionCount(squawk);
  for (const channelId of channelIds(squawk)) {
    const channel = squawk.channels[channelId];
    if (channel && channel.unreadCount > 0) count += unreadMentions(channelId, channel);
  }
  return count;
}

/** True when there is unread ambient chatter but nothing badge-worthy (quiet dot, no number). */
export function hasAmbientUnread(squawk: SquawkState): boolean {
  return attentionCount(squawk) === 0 && unreadTotal(squawk) > 0;
}
