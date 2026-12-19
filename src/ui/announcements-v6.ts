/**
 * Screen-reader lines for the V6 events (surges, The Rewrite, stickers, quirks, Autopilot). Pure and
 * DOM-free; `announcements.ts` spreads this table into its own, so one announcer reads everything.
 * Self-contained (no import back into `announcements.ts`) to keep the module graph acyclic.
 */
import { BRAND } from "../core/content/brand";
import { getStickerDef } from "../core/content/v6/stickers";
import type { V6DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { formatDollars, formatNumber } from "./format";

export interface V6Announcement {
  readonly text: string;
  readonly politeness: "polite" | "assertive";
}

type V6EventMap = { readonly [E in V6DomainEvent as E["type"]]: E };
type V6AnnouncementTable = {
  readonly [K in keyof V6EventMap]?: (
    event: V6EventMap[K],
    state: GameState,
  ) => V6Announcement | null;
};

function polite(text: string): V6Announcement {
  return { text, politeness: "polite" };
}

/** `+3% cash` → `plus 3 percent cash` (sticker passives read aloud). */
export function spokenPassive(text: string): string {
  return text
    .replace(/^\+/, "plus ")
    .replace(/^-/, "minus ")
    .replace(/%/g, " percent")
    .replace(/\s+/g, " ")
    .trim();
}

function surgeStarted(
  event: Extract<V6DomainEvent, { type: "SurgeStarted" }>,
): V6Announcement | null {
  const secs = formatNumber(event.durationSec);
  if (event.kind === "front_page") {
    return polite(
      `Front page of Hacker Feed! Users times 10 for ${secs} seconds. Autoscale to keep up.`,
    );
  }
  if (event.kind === "influencer_bug") {
    return polite(`An influencer tweeted your bug. Lean in or patch it, ${secs} seconds.`);
  }
  return null;
}

function surgeEnded(event: Extract<V6DomainEvent, { type: "SurgeEnded" }>): V6Announcement {
  const cash = `plus ${formatDollars(event.dollarsGained)}`;
  if (event.kind === "product_hunt") return polite(`Product Hunt number 1 of the day! ${cash}`);
  return polite(`Surge over: plus ${formatNumber(event.usersGained)} users, ${cash}`);
}

function stickerDropped(event: Extract<V6DomainEvent, { type: "StickerDropped" }>) {
  const def = getStickerDef(event.stickerId);
  if (def === undefined) return null;
  return polite(`New sticker: ${def.name}. ${spokenPassive(def.passiveText)}.`);
}

function rewriteCompleted(event: Extract<V6DomainEvent, { type: "RewriteCompleted" }>) {
  return polite(
    event.success
      ? `Rewrote it in Rust. Throughput times ${event.throughputMult.toFixed(2)}.`
      : "Rewrite abandoned. Tech debt back to 50 percent.",
  );
}

function agentWandered(event: Extract<V6DomainEvent, { type: "AgentWandered" }>) {
  if (event.outcome === "broke") return polite(`${BRAND} wandered off. Something's off.`);
  const users = formatNumber(event.usersGained);
  return polite(`${BRAND} shipped ${event.featureName}. Nobody asked. Plus ${users} users.`);
}

function autopilotEnded(event: Extract<V6DomainEvent, { type: "AutopilotEnded" }>) {
  if (event.outcome === "cascade") return null;
  const summary = `${formatNumber(event.ticketsShipped)} PRs, plus ${formatDollars(event.dollarsEarned)}`;
  return polite(`Autopilot ${event.outcome === "brilliant" ? "finished" : "stopped"}: ${summary}`);
}

export const V6_ANNOUNCEMENTS: V6AnnouncementTable = {
  SurgeStarted: surgeStarted,
  SurgeEnded: surgeEnded,
  StickerDropped: stickerDropped,
  RewriteAvailable: () => polite("Tech debt is full. The Rewrite is ready."),
  RewriteStarted: (event) =>
    polite(
      `The Rewrite! Smash ${formatNumber(event.target)} legacy files in ${formatNumber(event.durationSec)} seconds.`,
    ),
  RewriteCompleted: rewriteCompleted,
  MergeLordActivated: (event) =>
    polite(
      `Merge Lord! Times ${String(event.multiplier)} throughput for ${formatNumber(event.durationSec)} seconds.`,
    ),
  AgentWandered: agentWandered,
  TestNecromancerBounty: (event) =>
    polite(`Test Necromancer bounty, plus ${formatDollars(event.bonusDollars)}`),
  AutopilotEnded: autopilotEnded,
};
