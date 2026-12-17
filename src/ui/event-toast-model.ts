/**
 * Pure helpers for the event toast layer: milestone / perf-review toast items, a calm one-at-a-time
 * queue, and the Golden Prompt note copy + deterministic resting position. No DOM access.
 */
import { getAchievement } from "../core/content/act23/achievements";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { careerLabel, milestoneCopy, perfReviewText } from "./announcements";
import { formatCountdown, formatDollars } from "./format";

export type ToastKind = "milestone" | "perf_review" | "achievement";

/** Sprite icon per toast kind. */
export const TOAST_ICONS: Readonly<Record<ToastKind, string>> = {
  milestone: "star",
  perf_review: "brief",
  achievement: "check",
};

export interface ToastItem {
  readonly id: string;
  readonly kind: ToastKind;
  readonly title: string;
  readonly body: string;
  readonly reward: string | null;
}

export interface NotePosition {
  readonly x: number;
  readonly y: number;
}

/** Maximum toasts waiting behind the visible one; older extras are dropped so nothing piles up. */
export const TOAST_QUEUE_CAP = 4;

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const UINT32_RANGE = 4294967296;
const POSITION_BUCKET = 0x10000;

function achievementToast(event: DomainEvent): ToastItem | null {
  if (event.type !== "AchievementUnlocked") return null;
  const def = getAchievement(event.achievementId);
  return {
    id: `achievement:${event.achievementId}`,
    kind: "achievement",
    title: `Achievement · ${def?.title ?? "Unlocked"}`,
    body: def?.description ?? "",
    reward: null,
  };
}

function toastForEvent(event: DomainEvent, state: GameState): ToastItem | null {
  if (event.type === "MilestoneAchieved") {
    const copy = milestoneCopy(event.milestoneId);
    return {
      id: `milestone:${event.milestoneId}`,
      kind: "milestone",
      title: copy?.title ?? "Milestone",
      body: copy?.toastText ?? "",
      reward: event.rewardDollars > 0 ? `+${formatDollars(event.rewardDollars)}` : null,
    };
  }
  if (event.type === "ActAdvanced") {
    return {
      id: `perf_review:${String(event.to)}`,
      kind: "perf_review",
      title: `Perf review · ${careerLabel(event.careerLevel)}`,
      body: perfReviewText(state.stats),
      reward: null,
    };
  }
  return achievementToast(event);
}

/** Toast items for one update's events, in event order. */
export function toastsForEvents(
  events: readonly DomainEvent[],
  state: GameState,
): readonly ToastItem[] {
  const items: ToastItem[] = [];
  for (const event of events) {
    const item = toastForEvent(event, state);
    if (item) items.push(item);
  }
  return items;
}

/** Appends new toasts (skipping ids already queued) and keeps only the newest `cap` entries. */
export function enqueueToasts(
  queue: readonly ToastItem[],
  incoming: readonly ToastItem[],
  cap = TOAST_QUEUE_CAP,
): readonly ToastItem[] {
  const merged = [...queue];
  for (const item of incoming) {
    if (!merged.some((queued) => queued.id === item.id)) merged.push(item);
  }
  return merged.slice(Math.max(0, merged.length - cap));
}

function hashString(text: string): number {
  let hash = FNV_OFFSET;
  for (let i = 0; i < text.length; i += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(i), FNV_PRIME);
  }
  return hash >>> 0;
}

/** Deterministic 0..1 resting position for a Golden Prompt note, derived from its event id. */
export function goldenNotePosition(eventId: string): NotePosition {
  const hash = hashString(eventId);
  return {
    x: (hash % POSITION_BUCKET) / POSITION_BUCKET,
    y: Math.floor(hash / POSITION_BUCKET) / (UINT32_RANGE / POSITION_BUCKET),
  };
}

/** Remaining-time label on the drifting note ("0:05"). */
export function goldenNoteCountdown(remainingSec: number): string {
  return formatCountdown(remainingSec);
}

/** Pill text while the Golden Prompt burst is active. */
export function goldenActiveText(remainingSec: number): string {
  return `Perfect vibes · ${formatCountdown(remainingSec)}`;
}
