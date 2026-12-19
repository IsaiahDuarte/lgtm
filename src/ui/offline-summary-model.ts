/**
 * Pure presentation model for the Offline Agent Shipping Summary dialog (spec §2.7) and legacy
 * offline toast fallback. Structural inputs mirror `shell/offline.ts` so `src/ui/` stays decoupled
 * from `src/shell/` and runs in Vitest (node).
 */
import { OFFLINE_AGENT_COPY } from "../core/content/v6/v6-copy";
import { formatDollars, formatNumber } from "./format";

/** Minimum offline seconds required to show the rich agent summary modal (2 minutes, spec §2.7). */
export const OFFLINE_DIALOG_MIN_SEC = 120;
/** Duration of the 0 → N count-up animation on stat tiles (ms). */
export const OFFLINE_COUNTUP_MS = 900;

const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const MAX_FEATURES = 3;

export interface OfflineAgentInput {
  readonly agentName: string;
  readonly elapsedSec: number;
  readonly ticketsShipped: number;
  readonly hunksJudged: number;
  readonly dollarsFromShips: number;
  readonly incidents: number;
  readonly incidentsHandled: number;
  readonly apologies: number;
  readonly features: readonly string[];
}

export interface OfflineSummaryInput {
  readonly cappedSec: number;
  readonly dollarsEarned: number;
  readonly unreadMessages: number;
  readonly incidentsHandled: number;
  readonly usersLost: number;
  readonly agent?: OfflineAgentInput | null;
}

export type OfflineHeroTone = "plain" | "money" | "danger" | "ok";

export interface OfflineHeroSegment {
  readonly text: string;
  readonly tone: OfflineHeroTone;
}

export interface OfflineStatTile {
  readonly id: "shipped" | "earned" | "incidents" | "apologies";
  readonly label: string;
  readonly targetValue: number;
  readonly format: "number" | "dollars";
  readonly tone: "default" | "money" | "danger" | "ok";
  readonly sub: string | null;
  readonly iconId: string | null;
}

export interface OfflineSummaryModel {
  readonly durationLabel: string;
  readonly heroSegments: readonly OfflineHeroSegment[];
  readonly heroSpoken: string;
  readonly tiles: readonly OfflineStatTile[];
  readonly features: readonly string[];
  readonly totalDollars: number;
  readonly ctaLabel: string;
}

/** True when the player was away ≥ 2 min and has a structured autonomous agent report. */
export function shouldShowOfflineDialog(summary: OfflineSummaryInput): boolean {
  return (
    summary.agent !== undefined &&
    summary.agent !== null &&
    summary.cappedSec >= OFFLINE_DIALOG_MIN_SEC
  );
}

/** Compact human duration (`2h 14m`, `45m`, `8h`). */
export function formatAwayDuration(sec: number): string {
  const totalMinutes = Math.max(1, Math.round(sec / SECONDS_PER_MINUTE));
  const hours = Math.floor(totalMinutes / MINUTES_PER_HOUR);
  const minutes = totalMinutes % MINUTES_PER_HOUR;
  if (hours <= 0) return `${String(minutes)}m`;
  if (minutes <= 0) return `${String(hours)}h`;
  return `${String(hours)}h ${String(minutes)}m`;
}

/** Concise one-line summary for the legacy offline catch-up toast when no agent report exists. */
export function legacyOfflineToastText(summary: OfflineSummaryInput): string {
  const parts = [`+${formatDollars(summary.dollarsEarned)}`];
  if (summary.unreadMessages > 0) parts.push(`${String(summary.unreadMessages)} unread`);
  if (summary.incidentsHandled > 0) {
    parts.push(`On-Call Bot fixed ${formatNumber(summary.incidentsHandled)} incidents`);
  }
  if (summary.usersLost > 0) parts.push(`-${formatNumber(summary.usersLost)} users`);
  return parts.join(" · ");
}

function breaksText(count: number): string {
  if (count === 1) return "once";
  if (count === 2) return "twice";
  return `${formatNumber(count)} times`;
}

function joinClauses(clauses: readonly (readonly OfflineHeroSegment[])[]): OfflineHeroSegment[] {
  const out: OfflineHeroSegment[] = [];
  clauses.forEach((clause, index) => {
    if (index > 0) {
      const sep = index === clauses.length - 1 ? ", and " : ", ";
      out.push({ text: sep, tone: "plain" });
    }
    out.push(...clause);
  });
  out.push({ text: ".", tone: "plain" });
  return out;
}

function buildHeroSegments(agent: OfflineAgentInput, totalDollars: number): OfflineHeroSegment[] {
  const clauses: (readonly OfflineHeroSegment[])[] = [];
  const noun = agent.ticketsShipped === 1 ? "ticket" : "tickets";
  clauses.push([
    { text: `${agent.agentName} shipped `, tone: "plain" },
    { text: `${formatNumber(agent.ticketsShipped)} ${noun}`, tone: "ok" },
  ]);
  if (totalDollars > 0) {
    clauses.push([
      { text: "earned ", tone: "plain" },
      { text: formatDollars(totalDollars), tone: "money" },
    ]);
  }
  if (agent.incidents <= 0) {
    clauses.push([{ text: OFFLINE_AGENT_COPY.cleanSuffix, tone: "plain" }]);
  } else {
    clauses.push([
      { text: "broke prod ", tone: "plain" },
      { text: breaksText(agent.incidents), tone: "danger" },
    ]);
  }
  if (agent.apologies > 0) {
    clauses.push([{ text: `apologized ${formatNumber(agent.apologies)} times`, tone: "plain" }]);
  }
  return joinClauses(clauses);
}

function buildIncidentTile(agent: OfflineAgentInput): OfflineStatTile {
  if (agent.incidents <= 0) {
    return {
      id: "incidents",
      label: "incidents",
      targetValue: 0,
      format: "number",
      tone: "ok",
      sub: "all green",
      iconId: "check",
    };
  }
  if (agent.incidentsHandled > 0) {
    return {
      id: "incidents",
      label: "rolled back",
      targetValue: agent.incidentsHandled,
      format: "number",
      tone: "ok",
      sub: "On-Call Bot",
      iconId: "shield",
    };
  }
  return {
    id: "incidents",
    label: "broke prod",
    targetValue: agent.incidents,
    format: "number",
    tone: "danger",
    sub: null,
    iconId: "alert",
  };
}

function buildTiles(agent: OfflineAgentInput, totalDollars: number): readonly OfflineStatTile[] {
  return [
    {
      id: "shipped",
      label: "shipped",
      targetValue: agent.ticketsShipped,
      format: "number",
      tone: "default",
      sub: null,
      iconId: null,
    },
    {
      id: "earned",
      label: "earned",
      targetValue: totalDollars,
      format: "dollars",
      tone: "money",
      sub: null,
      iconId: null,
    },
    buildIncidentTile(agent),
    {
      id: "apologies",
      label: "sorrys",
      targetValue: agent.apologies,
      format: "number",
      tone: "default",
      sub: null,
      iconId: null,
    },
  ];
}

/** Builds the complete view model for the Offline Agent Shipping Summary dialog. */
export function buildOfflineSummaryModel(
  summary: OfflineSummaryInput,
  agent: OfflineAgentInput,
): OfflineSummaryModel {
  const totalDollars = summary.dollarsEarned + agent.dollarsFromShips;
  const heroSegments = buildHeroSegments(agent, totalDollars);
  const heroSpoken = heroSegments.map((seg) => seg.text).join("");
  return {
    durationLabel: formatAwayDuration(summary.cappedSec),
    heroSegments,
    heroSpoken,
    tiles: buildTiles(agent, totalDollars),
    features: agent.features.slice(0, MAX_FEATURES),
    totalDollars,
    ctaLabel: `Back to work (+${formatDollars(totalDollars)})`,
  };
}

/** Smooth cubic ease-out curve for the 900 ms stat count-up. */
export function easeOutCubic(progress01: number): number {
  const t = Math.min(1, Math.max(0, progress01));
  return 1 - (1 - t) ** 3;
}

/** Formats a stat tile's value at `progress01` ∈ [0, 1] during the count-up. */
export function formatTileValueAt(tile: OfflineStatTile, progress01: number): string {
  const value = Math.round(tile.targetValue * easeOutCubic(progress01));
  return tile.format === "dollars" ? formatDollars(value) : formatNumber(value);
}
