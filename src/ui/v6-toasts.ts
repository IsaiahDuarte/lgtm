/**
 * V6 celebration / heads-up toasts for the single notice slot (spec §2.2, §2.3, §2.6, §3.2.4):
 * Product Hunt #1, Agent Wander (viral / broke), the first Test Necromancer bounty, sticker drops,
 * Merge Lord, The Rewrite result and the Autopilot climax. Pure DomainEvent → ToastItem mapping;
 * the overlay composition feeds them to `notices.pushToast`. Ids are unique per occurrence so the
 * queue's de-dupe never swallows a repeat.
 */
import { BRAND } from "../core/content/brand";
import { getStickerDef } from "../core/content/v6/stickers";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import type { ToastItem } from "./event-toast-model";
import { formatDollars, formatNumber } from "./format";

/** Rewrite stacks cap (spec §2.5): shown as `stack 1/3`. */
const REWRITE_STACK_CAP = 3;

function toastId(kind: string, state: GameState): string {
  return `v6:${kind}:${state.clock.elapsedSec.toFixed(2)}`;
}

function win(id: string, iconId: string, title: string, body = "", reward: string | null = null) {
  const toast: ToastItem = { id, kind: "v6_win", title, body, reward, iconId };
  return toast;
}

function wanderToast(event: Extract<DomainEvent, { type: "AgentWandered" }>, state: GameState) {
  if (event.outcome === "viral") {
    const title = `${BRAND} shipped something nobody asked for: “${event.featureName}”`;
    const reward = `+${formatNumber(event.usersGained)} users`;
    return win(toastId("wander", state), "wander", title, "", reward);
  }
  const broke: ToastItem = {
    id: toastId("wander-broke", state),
    kind: "v6_warn",
    title: `${BRAND} wandered off and ${event.featureName}. Something's off.`,
    body: "",
    reward: null,
    iconId: "wander",
  };
  return broke;
}

function stickerToast(stickerId: string): ToastItem | null {
  const def = getStickerDef(stickerId);
  if (def === undefined) return null;
  return {
    id: `sticker:${stickerId}`,
    kind: "sticker",
    title: `New sticker · ${def.name}`,
    body: def.passiveText,
    reward: null,
    stickerId,
  };
}

function rewriteToast(event: Extract<DomainEvent, { type: "RewriteCompleted" }>, state: GameState) {
  if (event.success) {
    const stack = `stack ${String(event.stacks)}/${String(REWRITE_STACK_CAP)}`;
    const body = `Throughput ×${event.throughputMult.toFixed(2)} (${stack})`;
    return win(toastId("rewrite", state), "rewrite", "Rewrote it in Rust", body);
  }
  const failed: ToastItem = {
    id: toastId("rewrite-fail", state),
    kind: "v6_warn",
    title: "Rewrite abandoned",
    body: "Tech debt back to 50%",
    reward: null,
    iconId: "rewrite",
  };
  return failed;
}

function autopilotToast(event: Extract<DomainEvent, { type: "AutopilotEnded" }>, state: GameState) {
  if (event.outcome === "cascade") return null;
  const prs = `${formatNumber(event.ticketsShipped)} PRs · +${formatDollars(event.dollarsEarned)}`;
  if (event.outcome === "cancelled") {
    return win(
      toastId("autopilot", state),
      "autopilot",
      `Autopilot off · ${prs}`,
      "You took back the wheel.",
    );
  }
  const bugs = `${formatNumber(event.bugsShipped)} bugs shipped (they're fine)`;
  return win(toastId("autopilot", state), "autopilot", `Autopilot · ${prs}`, bugs);
}

function toastForEvent(event: DomainEvent, state: GameState): ToastItem | null {
  if (event.type === "SurgeEnded") {
    if (event.kind !== "product_hunt") return null;
    return win(
      toastId("product-hunt", state),
      "rocket",
      `Product Hunt #1 of the day · +${formatDollars(event.dollarsGained)}`,
    );
  }
  if (event.type === "AgentWandered") return wanderToast(event, state);
  if (event.type === "TestNecromancerBounty") {
    if (event.count !== 1) return null;
    return win(
      toastId("necromancer", state),
      "necromancer",
      "Test Necromancer",
      `Coverage Gate caught ${BRAND} deleting tests. You get paid for it now.`,
      `+${formatDollars(event.bonusDollars)}`,
    );
  }
  if (event.type === "StickerDropped") return stickerToast(event.stickerId);
  if (event.type === "MergeLordActivated") {
    const body = `${formatNumber(event.durationSec)}s of double throughput`;
    return win(
      toastId("merge-lord", state),
      "merge-lord",
      `Merge Lord ×${String(event.multiplier)}`,
      body,
    );
  }
  if (event.type === "RewriteCompleted") return rewriteToast(event, state);
  if (event.type === "AutopilotEnded") return autopilotToast(event, state);
  return null;
}

/** V6 toasts for one update's events, in event order. */
export function v6ToastsForEvents(
  events: readonly DomainEvent[],
  state: GameState,
): readonly ToastItem[] {
  const items: ToastItem[] = [];
  for (const event of events) {
    const item = toastForEvent(event, state);
    if (item !== null) items.push(item);
  }
  return items;
}
