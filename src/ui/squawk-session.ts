/**
 * Pure Squawk "session" helpers. Opening Squawk marks everything read in core (the badge never
 * counts chatter), so the panel keeps its own snapshot of what was unread when it opened: those
 * messages stay grouped under "New" until the player closes Squawk or taps "Mark all read".
 */
import type { SquawkState } from "../core/squawk-types";
import { channelIds } from "./squawk-model";
import type { UnifiedSquawkMessage } from "./squawk-model";

/** Inputs for one frame of the session snapshot. */
export interface SquawkSessionFrame {
  readonly kept: ReadonlySet<string>;
  readonly squawk: SquawkState;
  readonly wasShown: boolean;
  readonly isShown: boolean;
}

/** Ids core currently counts as unread (the newest `unreadCount` messages of each channel). */
export function coreUnreadIds(squawk: SquawkState): readonly string[] {
  const ids: string[] = [];
  for (const channelId of channelIds(squawk)) {
    const channel = squawk.channels[channelId];
    if (!channel || channel.unreadCount <= 0) continue;
    const unread = channel.messages.slice(-channel.unreadCount);
    for (const message of unread) ids.push(message.id);
  }
  return ids;
}

/**
 * Next "kept unread" snapshot: every id core counts as unread is latched; the latch is cleared
 * when the session ends (Squawk hidden after being shown). Returns `kept` itself when unchanged.
 */
export function nextKeptUnread(frame: SquawkSessionFrame): ReadonlySet<string> {
  const ended = frame.wasShown && !frame.isShown;
  const base: ReadonlySet<string> = ended ? new Set() : frame.kept;
  const fresh = coreUnreadIds(frame.squawk).filter((id) => !base.has(id));
  if (fresh.length === 0) return ended ? base : frame.kept;
  return new Set([...base, ...fresh]);
}

/** Count of entries in the "New" group of a unified stream. */
export function newMessageCount(items: readonly UnifiedSquawkMessage[]): number {
  return items.filter((item) => item.isUnread).length;
}

/** Header copy for the "New" group (`3 new`), or "" when everything is read. */
export function newCountLabel(count: number): string {
  if (count <= 0) return "";
  return count === 1 ? "1 new message" : `${String(count)} new messages`;
}

/** True when two rendered id lists match exactly (the feed DOM needs no reorder). */
export function sameIdOrder(previous: readonly string[], next: readonly string[]): boolean {
  return previous.length === next.length && previous.every((id, index) => id === next[index]);
}

/** True when the stream gained an unread message that was not rendered before (scroll to top). */
export function hasFreshUnread(
  previousIds: readonly string[],
  items: readonly UnifiedSquawkMessage[],
): boolean {
  const previous = new Set(previousIds);
  return items.some((item) => item.isUnread && !previous.has(item.message.id));
}
