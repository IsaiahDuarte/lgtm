/**
 * Pure model of the single Notification Slot, docked directly above the Prompt/LGTM dock (zero
 * button shift and never covers the PR card): AT MOST ONE item at a time, picked by strict priority
 * (DM decision → Active Timed Challenge → Golden Prompt → incoming-event warning → urgent Squawk
 * alert → one celebration toast → calm rate-capped Squawk peek). Each item rides one lane: gold
 * opportunity, red alarm, or a compact float.
 */
import { assertNever } from "../core/assert";
import { EVENTS_TUNING } from "../core/content/events";
import type {
  ActiveChallengeState,
  GoldenPromptState,
  PendingEventWarning,
} from "../core/domain-types";
import type { SquawkBanner, SquawkDmDecision } from "../core/squawk-types";
import type { GameState } from "../core/state";
import type { ToastItem } from "./event-toast-model";
import { formatCountdown, formatDollars, formatNumber } from "./format";

export type NoticeItem =
  | { readonly kind: "dm"; readonly key: string; readonly decision: SquawkDmDecision }
  | { readonly kind: "challenge"; readonly key: string; readonly challenge: ActiveChallengeState }
  | { readonly kind: "golden"; readonly key: string; readonly golden: GoldenPromptState }
  | { readonly kind: "warning"; readonly key: string; readonly warning: PendingEventWarning }
  | { readonly kind: "urgent"; readonly key: string; readonly banner: SquawkBanner }
  | { readonly kind: "toast"; readonly key: string; readonly toast: ToastItem }
  | { readonly kind: "peek"; readonly key: string; readonly banner: SquawkBanner };

/** Visual lane: gold opportunity (has a CTA), red alarm, or a compact celebration/peek float. */
export type NoticeLane = "opportunity" | "alarm" | "float";

/** Which lane an item rides. */
export function noticeLane(item: NoticeItem): NoticeLane {
  switch (item.kind) {
    case "dm":
    case "challenge":
    case "golden":
      return "opportunity";
    case "warning":
      return item.warning.kind === "incident" ? "alarm" : "opportunity";
    case "urgent":
      return "alarm";
    case "toast":
    case "peek":
      return "float";
  }
}

/** Newest urgent Squawk alert (incident / boss pages). */
export function urgentBanner(banners: readonly SquawkBanner[]): SquawkBanner | null {
  return banners.filter((banner) => banner.priority === "urgent").at(-1) ?? null;
}

/** Newest calm Squawk peek, muted automatically during Flow State and active incidents. */
export function calmPeekBanner(state: GameState): SquawkBanner | null {
  if (state.flow.activeRemainingSec > 0) return null;
  if (state.events.activeEvent?.kind === "incident") return null;
  if (state.events.pendingWarning?.kind === "incident") return null;
  return state.squawk.activeBanners.filter((banner) => banner.priority === "normal").at(-1) ?? null;
}

function goldenEvent(state: GameState): GoldenPromptState | null {
  const active = state.events.activeEvent;
  return active?.kind === "golden_prompt" ? active : null;
}

/**
 * The one item the slot shows right now (or null: the slot collapses to nothing). `peekFirst` lets a
 * waiting calm peek take its turn ahead of the next celebration toast.
 */
export function pickNotice(
  state: GameState,
  toast: ToastItem | null,
  suppressForTakeover = false,
  peekFirst = false,
): NoticeItem | null {
  if (suppressForTakeover) return null;
  const decision = state.squawk.pendingDmDecision;
  if (decision) return { kind: "dm", key: `dm:${decision.id}`, decision };
  const challenge = state.events.activeChallenge;
  if (challenge) return { kind: "challenge", key: `challenge:${challenge.id}`, challenge };
  const golden = goldenEvent(state);
  if (golden) return { kind: "golden", key: `golden:${golden.id}:${golden.phase}`, golden };
  const warning = state.events.pendingWarning;
  if (warning)
    return { kind: "warning", key: `warning:${warning.kind}:${warning.message}`, warning };
  const banner = urgentBanner(state.squawk.activeBanners);
  // The incident takeover already owns the page; its #incidents page would just repeat it.
  if (banner && state.events.activeEvent?.kind !== "incident") {
    return { kind: "urgent", key: `urgent:${banner.id}:${String(banner.count)}`, banner };
  }
  const peek = calmPeekBanner(state);
  const peekItem: NoticeItem | null = peek
    ? { kind: "peek", key: `peek:${peek.id}`, banner: peek }
    : null;
  if (peekFirst && peekItem) return peekItem;
  if (toast) return { kind: "toast", key: `toast:${toast.id}`, toast };
  return peekItem;
}

/** Concise live goal line for an active timed DM challenge. */
export function challengeGoalText(challenge: ActiveChallengeState): string {
  const progress = String(challenge.progress);
  const target = String(challenge.target);
  const isSingle = challenge.target === 1;
  switch (challenge.kind) {
    case "eod_demo":
      return isSingle ? "CEO Demo: Ship 1 PR" : `CEO Demo: ${progress}/${target} PRs`;
    case "review_sprint":
      return `Priya's Audit: ${progress}/${target} reviews`;
    case "skip_tests":
      return isSingle ? "Skip CI Sprint: Ship 1 PR" : `Skip CI Sprint: ${progress}/${target} PRs`;
    case "clean_ship":
      return isSingle
        ? "Clean Ship: Ship 1 clean PR"
        : `Clean Ship: ${progress}/${target} clean PRs`;
    case "prompt_sprint":
      return `Token Burn: ${progress}/${target} prompts`;
    default:
      return assertNever(challenge.kind);
  }
}

/** Reward preview text (`+$40 · +15 XP`), omitting zero components. */
export function challengeRewardText(rewardDollars: number, rewardXp: number): string {
  const parts: string[] = [];
  if (rewardDollars > 0) parts.push(`+${formatDollars(rewardDollars)}`);
  if (rewardXp > 0) parts.push(`+${formatNumber(rewardXp)} XP`);
  return parts.join(" · ");
}

/** Live countdown beside the active challenge goal (`0:41 left`). */
export function challengeTimerText(challenge: ActiveChallengeState): string {
  return `${formatCountdown(challenge.remainingSec)} left`;
}

/** Remaining-time ratio (0..1) driving the active challenge countdown bar (`--p`). */
export function challengeProgressRatio(challenge: ActiveChallengeState): number {
  if (challenge.durationSec <= 0) return 0;
  return Math.max(0, Math.min(1, challenge.remainingSec / challenge.durationSec));
}

/** Bar copy for the Golden Prompt: `Golden Prompt · 5× speed` (compact across both phases). */
export function goldenTitle(golden: GoldenPromptState): string {
  return `Golden Prompt · ${String(golden.speedMultiplier)}× speed`;
}

/** Countdown beside the bar: time left to claim, or time left in the burst. */
export function goldenTimer(golden: GoldenPromptState): string {
  const clock = formatCountdown(golden.remainingSec);
  return golden.phase === "active" ? `${clock} left` : `Expires ${clock}`;
}

/** Spoken label of the Claim button. */
export function goldenClaimLabel(golden: GoldenPromptState): string {
  const burst = Math.round(EVENTS_TUNING.goldenPrompt.activeDurationSec);
  const speed = String(golden.speedMultiplier);
  return `Claim Golden Prompt: ${speed} times speed for ${String(burst)} seconds. ${formatCountdown(golden.remainingSec)} left to claim.`;
}

/** Offline catch-up summary as a celebration toast. */
export function offlineToast(summary: string): ToastItem {
  return {
    id: "offline",
    kind: "offline",
    title: "While you were away",
    body: summary,
    reward: null,
  };
}
