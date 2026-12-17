/**
 * Pure model of the single Notification Slot under the header: AT MOST ONE item at a time, picked
 * by strict priority (DM decision → Golden Prompt → incoming-event warning → urgent Squawk alert →
 * one celebration toast). Calm Squawk chatter never reaches the slot; it waits in the Squawk tab.
 */
import { EVENTS_TUNING } from "../core/content/events";
import type { GoldenPromptState, PendingEventWarning } from "../core/domain-types";
import type { SquawkBanner, SquawkDmDecision } from "../core/squawk-types";
import type { GameState } from "../core/state";
import type { ToastItem } from "./event-toast-model";
import { formatCountdown } from "./format";

export type NoticeItem =
  | { readonly kind: "dm"; readonly key: string; readonly decision: SquawkDmDecision }
  | { readonly kind: "golden"; readonly key: string; readonly golden: GoldenPromptState }
  | { readonly kind: "warning"; readonly key: string; readonly warning: PendingEventWarning }
  | { readonly kind: "urgent"; readonly key: string; readonly banner: SquawkBanner }
  | { readonly kind: "toast"; readonly key: string; readonly toast: ToastItem };

/** Newest urgent Squawk alert (incident / boss pages); calm banners are never surfaced. */
export function urgentBanner(banners: readonly SquawkBanner[]): SquawkBanner | null {
  return banners.filter((banner) => banner.priority === "urgent").at(-1) ?? null;
}

function goldenEvent(state: GameState): GoldenPromptState | null {
  const active = state.events.activeEvent;
  return active?.kind === "golden_prompt" ? active : null;
}

/** The one item the slot shows right now (or null: the slot collapses to nothing). */
export function pickNotice(state: GameState, toast: ToastItem | null): NoticeItem | null {
  const decision = state.squawk.pendingDmDecision;
  if (decision) return { kind: "dm", key: `dm:${decision.id}`, decision };
  const golden = goldenEvent(state);
  if (golden) return { kind: "golden", key: `golden:${golden.id}:${golden.phase}`, golden };
  const warning = state.events.pendingWarning;
  if (warning)
    return { kind: "warning", key: `warning:${warning.kind}:${warning.message}`, warning };
  const banner = urgentBanner(state.squawk.activeBanners);
  if (banner) return { kind: "urgent", key: `urgent:${banner.id}:${String(banner.count)}`, banner };
  return toast ? { kind: "toast", key: `toast:${toast.id}`, toast } : null;
}

/** Bar copy for the Golden Prompt: `Golden Prompt · 5× speed · 10s`, or the live burst. */
export function goldenTitle(golden: GoldenPromptState): string {
  const speed = `${String(golden.speedMultiplier)}× speed`;
  if (golden.phase === "active") return `Golden Prompt active · ${speed}`;
  const burst = Math.round(EVENTS_TUNING.goldenPrompt.activeDurationSec);
  return `Golden Prompt · ${speed} · ${String(burst)}s`;
}

/** Countdown beside the bar: time left to claim, or time left in the burst. */
export function goldenTimer(golden: GoldenPromptState): string {
  const clock = formatCountdown(golden.remainingSec);
  return golden.phase === "active" ? `${clock} left` : `Claim in ${clock}`;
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
