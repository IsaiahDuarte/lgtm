/**
 * Pure Foreman Feed model (spec §3.2.2): `state.reviewQueue` items plus the editor hunks
 * (streaming, pending, reviewing, recently accepted) as 44px cards, newest at the bottom. Beyond 8
 * pending cards the rest collapse into one `+N more queued` pile row (with `Sweep N (YOLO)` when
 * YOLO Mode is owned). Bug Sense heat never leaks without the skill. DOM-free.
 */
import { tierName } from "../core/content/brand";
import type { EditorHunk, HunkHandoffMeta, QueuedReviewItem } from "../core/domain-types";
import type { GameState } from "../core/state";
import {
  formatDiffStat,
  hunkDiffStat,
  isUpgradeOwned,
  modelDisplayName,
  resolveHunkFilePath,
  splitFilePath,
} from "./hunk-meta";
import { compactDollars } from "./objective-model";

export const MAX_PENDING_CARDS = 8;

export type FeedCardState = "streaming" | "pending" | "scanned" | "hot" | "accepted" | "queued";

export type FeedHandoffKind = "ok" | "flag" | "none";

export interface FeedHandoffBadge {
  readonly kind: FeedHandoffKind;
  readonly iconId: "check" | "flag" | null;
  readonly text: string;
  readonly spoken: string;
}

export interface FeedCard {
  readonly key: string;
  /** Changes only when something visible on the card changes. */
  readonly signature: string;
  readonly state: FeedCardState;
  /** Tap target: `StartReviewHunk` for pending hunks, `null` when the card is not pressable. */
  readonly hunkId: string | null;
  readonly iconId: string;
  readonly file: string;
  readonly added: string;
  readonly removed: string;
  readonly badge: string;
  readonly isCrit: boolean;
  readonly handoff: FeedHandoffBadge | null;
  readonly agent: string;
  readonly ariaLabel: string;
}

export interface FeedPile {
  readonly count: number;
  readonly text: string;
  readonly canSweep: boolean;
  readonly sweepText: string;
}

export interface FeedModel {
  readonly cards: readonly FeedCard[];
  readonly pile: FeedPile | null;
}

/** Cash + crit flag of a hunk accepted moments ago (kept 600 ms by the view). */
export interface RecentAccept {
  readonly dollars: number;
  readonly isCrit: boolean;
}

const ICONS: Readonly<Record<FeedCardState, string>> = {
  streaming: "dot",
  pending: "dot",
  scanned: "eye",
  hot: "flame",
  accepted: "check",
  queued: "queue",
};

const BADGES: Readonly<Record<FeedCardState, string>> = {
  streaming: "writing",
  pending: "",
  scanned: "scan ✓",
  hot: "sense",
  accepted: "",
  queued: "in queue",
};

function hunkState(hunk: EditorHunk, hasSense: boolean): FeedCardState {
  if (hunk.status === "streaming") return "streaming";
  if (hunk.status === "accepted" || hunk.status === "fixed") return "accepted";
  if (hasSense && hunk.bug !== null) return "hot";
  return hunk.reviewedByPlayer ? "scanned" : "pending";
}

function buildHandoffBadge(meta: HunkHandoffMeta | undefined): FeedHandoffBadge | null {
  if (meta === undefined) return null;
  const reviewer = tierName(meta.reviewedByTier);
  if (meta.handoffState === "approved") {
    return { kind: "ok", iconId: "check", text: reviewer, spoken: `Reviewed by ${reviewer}` };
  }
  if (meta.handoffState === "flagged") {
    return { kind: "flag", iconId: "flag", text: "Flagged", spoken: `Flagged by ${reviewer}` };
  }
  return { kind: "none", iconId: null, text: "Unreviewed", spoken: "Unreviewed" };
}

function cardAria(
  file: string,
  added: string,
  removed: string,
  badge: string,
  handoff: FeedHandoffBadge | null,
): string {
  const parts = [file, `${added} ${removed}`];
  if (badge !== "") parts.push(badge);
  if (handoff !== null) parts.push(handoff.spoken);
  return parts.join(", ");
}

function cardSignature(
  key: string,
  state: FeedCardState,
  file: string,
  added: string,
  removed: string,
  badge: string,
  isCrit: boolean,
  handoff: FeedHandoffBadge | null,
): string {
  return [key, state, file, added, removed, badge, isCrit, handoff?.kind, handoff?.text].join("|");
}

function card(
  key: string,
  state: FeedCardState,
  hunk: EditorHunk | QueuedReviewItem,
  agent: string,
  accept?: RecentAccept,
): FeedCard {
  const path = "templateId" in hunk ? resolveHunkFilePath(hunk) : "queued change";
  const stat = "templateId" in hunk ? hunkDiffStat(hunk) : { added: 0, removed: 0 };
  const diff = formatDiffStat(stat);
  const file = splitFilePath(path).name;
  const badge = accept ? `+${compactDollars(accept.dollars)}` : BADGES[state];
  const isPressable = state !== "streaming" && state !== "accepted" && state !== "queued";
  const handoff = "templateId" in hunk ? buildHandoffBadge(hunk.handoff) : null;
  const isCrit = accept?.isCrit === true;
  return {
    key,
    signature: cardSignature(key, state, file, diff.added, diff.removed, badge, isCrit, handoff),
    state,
    hunkId: isPressable && "templateId" in hunk ? hunk.id : null,
    iconId: ICONS[state],
    file,
    added: diff.added,
    removed: diff.removed,
    badge,
    isCrit,
    handoff,
    agent,
    ariaLabel: cardAria(file, diff.added, diff.removed, badge, handoff),
  };
}

function pileFor(count: number, state: GameState): FeedPile | null {
  if (count <= 0) return null;
  const total = state.editor.hunks.filter((hunk) => hunk.status === "pending").length;
  return {
    count,
    text: `+${String(count)} more queued`,
    canSweep: isUpgradeOwned(state.upgrades.tools, "yolo_mode_unlock"),
    sweepText: `Sweep ${String(total)} (YOLO)`,
  };
}

function sortFlaggedFirst(cards: readonly FeedCard[]): readonly FeedCard[] {
  const flagged: FeedCard[] = [];
  const rest: FeedCard[] = [];
  for (const item of cards) {
    if (item.handoff?.kind === "flag") flagged.push(item);
    else rest.push(item);
  }
  return flagged.length === 0 ? cards : [...flagged, ...rest];
}

/** Builds the feed: flagged cards floated to top, then queue items + hunks, pile-up last. */
export function buildFeed(
  state: GameState,
  recent: ReadonlyMap<string, RecentAccept> = new Map(),
): FeedModel {
  const hasSense = isUpgradeOwned(state.upgrades.skills, "bug_sense");
  const agent = modelDisplayName(state.model.activeModelId).charAt(0);
  const hunkIds = new Set(state.editor.hunks.map((hunk) => hunk.id));
  const cards: FeedCard[] = state.reviewQueue
    .filter((item) => !hunkIds.has(item.hunkId))
    .map((item) => card(`q:${item.id}`, "queued", item, agent));
  const orderedHunks = [
    ...state.editor.hunks.filter((h) => h.handoff?.handoffState === "flagged"),
    ...state.editor.hunks.filter((h) => h.handoff?.handoffState !== "flagged"),
  ];
  let pending = 0;
  let piled = 0;
  for (const hunk of orderedHunks) {
    const cardState = hunkState(hunk, hasSense);
    const accept = recent.get(hunk.id);
    if (cardState === "accepted" && accept === undefined) continue;
    if (cardState !== "streaming" && cardState !== "accepted") pending += 1;
    if (pending > MAX_PENDING_CARDS && cardState !== "streaming" && cardState !== "accepted") {
      piled += 1;
      continue;
    }
    cards.push(card(`h:${hunk.id}`, cardState, hunk, agent, accept));
  }
  return { cards: sortFlaggedFirst(cards), pile: pileFor(piled, state) };
}
