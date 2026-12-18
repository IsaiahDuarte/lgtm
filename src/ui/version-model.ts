/**
 * Pure header presentation helpers: company + live product version (`Bluefin v0.1`, `Sprout v1.0`),
 * career promotion progress bar, token status tones/refill rate, and user capacity warning tones.
 */
import { ACT23_TUNING } from "../core/content/act23/tuning-act23";
import { ALL_TICKETS, getStoryTicketsForAct } from "../core/content/catalog";
import { CORE_TUNING } from "../core/content/events";
import type { ActNumber } from "../core/domain-types";
import { effectiveCareerXp } from "../core/selectors/selectors";
import type { GameState } from "../core/state";
import { formatNumber } from "./format";
import { workspaceName } from "./squawk-model";

/** Version major per act: Bluefin's Claims Portal (0.x), its Act 2 AI rewrite (2.x), Sprout (1.x). */
export const VERSION_MAJOR: Readonly<Record<ActNumber, number>> = { 1: 0, 2: 2, 3: 1 };

const ACT_BY_TICKET = new Map(ALL_TICKETS.map((ticket) => [ticket.id, ticket.act]));
const USER_CAPACITY_WARN_RATIO = 0.7;
const TOKEN_LOW_RATIO = 0.25;
const DECIMAL_REFILL_LIMIT = 10;
const TENTHS = 10;

function ticketAct(ticketId: string): ActNumber | undefined {
  return ACT_BY_TICKET.get(ticketId) ?? ACT_BY_TICKET.get(ticketId.split("#")[0] ?? "");
}

function clampRatio(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function storyTicketsShipped(state: GameState, act: ActNumber): number {
  const storyIds = new Set(getStoryTicketsForAct(act).map((ticket) => ticket.id));
  const shipped = new Set<string>();
  for (const id of state.sprint.shippedTicketIds) {
    if (storyIds.has(id)) shipped.add(id);
  }
  return shipped.size;
}

/** Tickets shipped during `act` (runtime `id#seq` ids included). */
export function shippedInAct(shippedTicketIds: readonly string[], act: ActNumber): number {
  return shippedTicketIds.filter((id) => ticketAct(id) === act).length;
}

/** `v0.3`: act major + tickets shipped this act. */
export function productVersion(act: ActNumber, shippedCount: number): string {
  return `v${String(VERSION_MAJOR[act])}.${String(Math.max(0, Math.floor(shippedCount)))}`;
}

/** Header identity text: `Bluefin v0.1` plus Act metadata for tooltip/aria. */
export interface VersionLabel {
  readonly act: string;
  readonly company: string;
  readonly version: string;
  readonly ariaLabel: string;
}

/** Everything the header's identity chip renders for the current state. */
export function versionLabel(state: GameState): VersionLabel {
  const { act } = state.clock;
  const shipped = shippedInAct(state.sprint.shippedTicketIds, act);
  const company = workspaceName(act);
  const version = productVersion(act, shipped);
  const features = shipped === 1 ? "1 feature shipped" : `${String(shipped)} features shipped`;
  return {
    act: `Act ${String(act)}`,
    company,
    version,
    ariaLabel: `Act ${String(act)}, ${company} ${version}, ${features}`,
  };
}

/** Compact desktop career / promotion progress toward the next act or finale. */
export interface CareerProgress {
  readonly ratio: number;
  readonly shortLabel: string;
  readonly detail: string;
  readonly isReady: boolean;
}

function act1Progress(state: GameState): CareerProgress {
  const reqTickets = CORE_TUNING.economy.act1CompletionTickets;
  const reqXp = CORE_TUNING.economy.act1PromotionXpRequired;
  const shipped = storyTicketsShipped(state, 1);
  const xpVal = Math.floor(effectiveCareerXp(state));
  const ticketRatio = clampRatio(shipped / reqTickets);
  const xpRatio = reqXp > 0 ? clampRatio(xpVal / reqXp) : 1;
  const isReady = shipped >= reqTickets && xpVal >= reqXp;
  return {
    ratio: clampRatio((ticketRatio + xpRatio) / 2),
    shortLabel: isReady ? "Promo ready" : "→ Mid",
    detail: isReady
      ? "Ready for promotion to Mid"
      : `${String(shipped)}/${String(reqTickets)} PRs · ${String(xpVal)}/${String(reqXp)} XP → Mid`,
    isReady,
  };
}

/** Computes progress toward the next career milestone (Act 1 -> Mid, Act 2 -> Senior, Act 3 -> Finale). */
export function careerProgress(state: GameState): CareerProgress {
  const { act } = state.clock;
  if (act === 1) return act1Progress(state);
  if (act === 2) {
    const req = ACT23_TUNING.progression.act2CompletionTickets;
    const shipped = storyTicketsShipped(state, 2);
    const isReady = state.jobHopOffer !== null || shipped >= req;
    return {
      ratio: clampRatio(shipped / req),
      shortLabel: isReady ? "Hop ready" : "→ Senior",
      detail: isReady
        ? "Ready to job-hop to Senior"
        : `${String(shipped)}/${String(req)} PRs → Senior`,
      isReady,
    };
  }
  if (state.ending !== null) {
    return { ratio: 1, shortLabel: "Endless", detail: "V1 complete — Endless mode", isReady: true };
  }
  const req = ACT23_TUNING.progression.act3CompletionTickets;
  const shipped = storyTicketsShipped(state, 3);
  const isReady = shipped >= req;
  return {
    ratio: clampRatio(shipped / req),
    shortLabel: isReady ? "The PR" : "→ Finale",
    detail: isReady ? "The PR is ready" : `${String(shipped)}/${String(req)} PRs → The PR`,
    isReady,
  };
}

/** Formats token refill rate compactly (`+0.9/s`, `+2.4/s`, `+12/s`). */
export function formatTokenRefill(refillPerSec: number): string {
  if (!Number.isFinite(refillPerSec) || refillPerSec <= 0) return "+0/s";
  if (refillPerSec < DECIMAL_REFILL_LIMIT) {
    const rounded = Math.round(refillPerSec * TENTHS) / TENTHS;
    return `+${rounded.toFixed(1)}/s`;
  }
  return `+${formatNumber(refillPerSec)}/s`;
}

export type TokenTone = "ok" | "low" | "danger";

/** Danger when tokens cannot pay for a prompt; amber warning below 25% of cap. */
export function tokenTone(tokens: number, tokenCap: number, promptTokenCost: number): TokenTone {
  if (tokens < promptTokenCost) return "danger";
  if (tokenCap > 0 && tokens / tokenCap < TOKEN_LOW_RATIO) return "low";
  return "ok";
}

export type UserCapacityTone = "ok" | "warn" | "over";

/** Amber warning once users reach 70% of server capacity; danger when overloaded. */
export function userCapacityTone(users: number, serverCapacity: number): UserCapacityTone {
  if (serverCapacity <= 0) return "ok";
  if (users > serverCapacity) return "over";
  if (users / serverCapacity >= USER_CAPACITY_WARN_RATIO) return "warn";
  return "ok";
}
