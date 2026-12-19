import { brandedName } from "../content/brand";
import { getModelCapabilities, getModelDef, getStoryTicketsForAct } from "../content/catalog";
import { tierOf } from "../content/model-tiers";
import { V6_TUNING } from "../content/v6/tuning-v6";
import { OFFLINE_AGENT_COPY } from "../content/v6/v6-copy";
import { effectiveDollarsPerSec, hasUpgradeEffect } from "../formulas";
import { effectiveRewriteThroughputMultiplier, stickerBonus } from "../formulas-v6";
import { getTicketDef } from "../progression/tickets";
import type { GameState } from "../state";
import { dollars } from "../units";
import type { Dollars, Seconds } from "../units";

/** Structured summary of offline autonomous agent ticket shipping while the player was away. */
export interface OfflineAgentReport {
  readonly agentName: string;
  readonly elapsedSec: number;
  readonly ticketsShipped: number;
  readonly hunksJudged: number;
  readonly cashEarned: Dollars;
  readonly dollarsFromShips: Dollars;
  readonly prodBreaks: number;
  readonly incidents: number;
  readonly incidentsHandled: number;
  readonly apologies: number;
  readonly headline: string;
  readonly features: readonly string[];
}

const SECONDS_PER_MINUTE = 60;
const HUNKS_PER_OFFLINE_TICKET = 12;

function isOfflineAgentEligible(state: GameState, clampedSec: Seconds): boolean {
  if (clampedSec < V6_TUNING.offlineAgent.minOfflineSec) return false;
  if (state.clock.act < 2) return false;
  if (!hasUpgradeEffect(state, "auto_merge") || !hasUpgradeEffect(state, "auto_deploy")) {
    return false;
  }
  return getModelCapabilities(state.model.activeModelId).autoPrompts;
}

function collectSampleFeatureTitles(state: GameState, count: number): readonly string[] {
  if (count <= 0) return [];
  const cap = Math.min(count, V6_TUNING.offlineAgent.maxFeatureTitles);
  const story = getStoryTicketsForAct(state.clock.act);
  const titles: string[] = [];
  const startIdx = Math.max(0, state.sprint.backlogIndex);
  for (let i = 0; i < cap; i += 1) {
    const id = state.sprint.backlogOrder[startIdx + i];
    if (id !== undefined) {
      titles.push(getTicketDef(id).title);
    } else {
      const fallback = story[(startIdx + i) % Math.max(1, story.length)];
      if (fallback !== undefined) titles.push(fallback.title);
    }
  }
  return titles;
}

function formatProdBreaks(prodBreaks: number): string {
  if (prodBreaks === 1) return "broke prod once";
  if (prodBreaks === 2) return "broke prod twice";
  return `broke prod ${String(prodBreaks)} times`;
}

function buildOfflineHeadline(
  agentName: string,
  ticketsShipped: number,
  cashEarned: Dollars,
  prodBreaks: number,
  apologies: number,
): string {
  const ticketWord = ticketsShipped === 1 ? "ticket" : "tickets";
  const parts: string[] = [
    `${agentName} shipped ${String(ticketsShipped)} ${ticketWord}`,
    `earned $${String(Math.round(cashEarned))}`,
  ];
  parts.push(prodBreaks <= 0 ? OFFLINE_AGENT_COPY.cleanSuffix : formatProdBreaks(prodBreaks));
  if (apologies > 0) {
    parts.push(`apologized ${String(apologies)} times`);
  }
  if (parts.length <= 2) return `${parts.join(" and ")}.`;
  return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1] ?? ""}.`;
}

function computeOfflineHunksJudged(state: GameState, clampedSec: Seconds): number {
  const cfg = V6_TUNING.offlineAgent;
  const offlineMinutes = clampedSec / SECONDS_PER_MINUTE;
  const lanes = Math.max(1, state.swarmLaneCount);
  const rewriteMult = effectiveRewriteThroughputMultiplier(state);
  const stickerMult = 1 + stickerBonus(state, "offlinePct");
  const hunksPerMin =
    cfg.baseHunksPerMin * lanes * rewriteMult * stickerMult * cfg.offlineRateFactor;
  return Math.max(1, Math.floor(hunksPerMin * offlineMinutes));
}

/**
 * Computes reduced-rate offline agent shipping when pipeline automation (`auto_merge` or
 * `auto_deploy`) is owned. Never advances past act/boss/job-hop story gates.
 */
export function computeOfflineAgentReport(
  state: GameState,
  clampedSec: Seconds,
  incidentCount: number,
  autoRolledBack: boolean,
): OfflineAgentReport | null {
  if (!isOfflineAgentEligible(state, clampedSec)) return null;
  const cfg = V6_TUNING.offlineAgent;
  const hunksJudged = computeOfflineHunksJudged(state, clampedSec);
  const ticketsShipped = Math.min(
    cfg.maxOfflineTickets,
    Math.max(1, Math.floor(hunksJudged / HUNKS_PER_OFFLINE_TICKET)),
  );
  const perTicketCash = Math.max(40, Math.round(effectiveDollarsPerSec(state) * 18));
  const cashEarned = dollars(ticketsShipped * perTicketCash);
  const model = getModelDef(state.model.activeModelId);
  const approxBugs = Math.floor(hunksJudged * (model?.bugChance ?? 0.1));
  const apologies =
    incidentCount * cfg.apologiesPerIncident +
    Math.floor(approxBugs / cfg.bugsPerApologyGroup) * cfg.apologiesPerBugGroup;
  const agentName =
    model !== undefined
      ? brandedName(tierOf(state.model.activeModelId))
      : OFFLINE_AGENT_COPY.defaultAgentName;

  return {
    agentName,
    elapsedSec: clampedSec,
    ticketsShipped,
    hunksJudged,
    cashEarned,
    dollarsFromShips: cashEarned,
    prodBreaks: incidentCount,
    incidents: incidentCount,
    incidentsHandled: autoRolledBack ? incidentCount : 0,
    apologies,
    headline: buildOfflineHeadline(agentName, ticketsShipped, cashEarned, incidentCount, apologies),
    features: collectSampleFeatureTitles(state, ticketsShipped),
  };
}
