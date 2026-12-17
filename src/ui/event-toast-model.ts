/**
 * Pure helpers for the celebration toasts shown in the single notice slot: milestone / perf-review /
 * achievement / offline catch-up items and a calm one-at-a-time queue. No DOM access.
 */
import { getAchievement } from "../core/content/act23/achievements";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { careerLabel, milestoneCopy, perfReviewText } from "./announcements";
import { formatDollars } from "./format";

export type ToastKind = "milestone" | "perf_review" | "achievement" | "offline";

/** Sprite icon per toast kind. */
export const TOAST_ICONS: Readonly<Record<ToastKind, string>> = {
  milestone: "star",
  perf_review: "brief",
  achievement: "check",
  offline: "mug",
};

export interface ToastItem {
  readonly id: string;
  readonly kind: ToastKind;
  readonly title: string;
  readonly body: string;
  readonly reward: string | null;
}

/** Maximum toasts waiting behind the visible one; older extras are dropped so nothing piles up. */
export const TOAST_QUEUE_CAP = 4;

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
