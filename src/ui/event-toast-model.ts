/**
 * Pure helpers for the celebration toasts shown in the single notice slot: milestone / perf-review /
 * achievement / offline catch-up items and a calm one-at-a-time queue. No DOM access.
 */
import { getAchievement } from "../core/content/act23/achievements";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { careerLabel, milestoneCopy, perfReviewText } from "./announcements";
import { formatDollars, formatNumber } from "./format";

export type ToastKind =
  | "milestone"
  | "perf_review"
  | "achievement"
  | "offline"
  | "challenge_ok"
  | "challenge_fail"
  | "v6_win"
  | "v6_warn"
  | "sticker";

/** Sprite icon per toast kind (a toast's own `iconId` wins). */
export const TOAST_ICONS: Readonly<Record<ToastKind, string>> = {
  milestone: "flag",
  perf_review: "brief",
  achievement: "trophy",
  offline: "mug",
  challenge_ok: "check",
  challenge_fail: "alert",
  v6_win: "surge",
  v6_warn: "alert",
  sticker: "stk-friday",
};

export interface ToastItem {
  readonly id: string;
  readonly kind: ToastKind;
  readonly title: string;
  readonly body: string;
  readonly reward: string | null;
  /** Overrides the kind's sprite icon (V6 surge / quirk / autopilot toasts). */
  readonly iconId?: string;
  /** Sticker drops render the die-cut sticker art instead of an icon. */
  readonly stickerId?: string;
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

function challengeRewardSuffix(rewardDollars: number, rewardXp: number): string {
  const parts: string[] = [];
  if (rewardDollars > 0) parts.push(`+${formatDollars(rewardDollars)}`);
  if (rewardXp > 0) parts.push(`+${formatNumber(rewardXp)} XP`);
  return parts.join(" · ");
}

function challengeToast(event: DomainEvent): ToastItem | null {
  if (event.type === "ChallengeCompleted") {
    const reward = challengeRewardSuffix(event.rewardDollars, event.rewardXp);
    return {
      id: `challenge_ok:${event.challengeId}`,
      kind: "challenge_ok",
      title: reward ? `Goal met! ${event.title} · ${reward}` : `Goal met! ${event.title}`,
      body: "",
      reward: null,
    };
  }
  if (event.type === "ChallengeFailed") {
    return {
      id: `challenge_fail:${event.challengeId}`,
      kind: "challenge_fail",
      title: `Missed goal: ${event.title}`,
      body: "",
      reward: null,
    };
  }
  return null;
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
  return challengeToast(event) ?? achievementToast(event);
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
