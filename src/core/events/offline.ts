import { ACT23_TUNING } from "../content/act23/tuning-act23";
import { syncDerivedEconomy } from "../economy/income";
import { effectiveDollarsPerSec, hasUpgradeEffect, incidentHazardPerMin } from "../formulas";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { mergeResult } from "../step-result";
import type { StepResult } from "../step-result";
import { addDollars, dollars, seconds, users } from "../units";
import type { Dollars, Seconds } from "../units";
import { computeOfflineAgentReport } from "../v6/offline-agent";
import type { OfflineAgentReport } from "../v6/offline-agent";
import { maybeGrantOfflineApologySticker } from "../v6/stickers";

export type { OfflineAgentReport } from "../v6/offline-agent";

const SECONDS_PER_MINUTE = 60;
const MAX_OFFLINE_INCIDENTS = 10;

/** Summary of offline revenue, incident outcomes, agent shipping, and Squawk catch-up digest. */
export interface OfflineCatchupSummary {
  readonly clampedSec: Seconds;
  readonly dollarsEarned: Dollars;
  readonly incidentCount: number;
  readonly autoRolledBack: boolean;
  readonly usersLost: number;
  readonly unreadCount: number;
  readonly agent?: OfflineAgentReport | null;
}

/** Result of applying an offline catch-up window to GameState. */
export interface OfflineCatchupResult extends StepResult {
  readonly summary: OfflineCatchupSummary;
}

function computeOfflineSummary(state: GameState, offlineSec: Seconds): OfflineCatchupSummary {
  const clampedSec = seconds(Math.max(0, Math.min(ACT23_TUNING.offline.maxOfflineSec, offlineSec)));
  const dollarsEarned = dollars(
    Math.round(
      effectiveDollarsPerSec(state) * clampedSec * ACT23_TUNING.offline.revenueRateMultiplier,
    ),
  );
  const expected = Math.floor(incidentHazardPerMin(state) * (clampedSec / SECONDS_PER_MINUTE));
  const incidentCount = Math.min(MAX_OFFLINE_INCIDENTS, Math.max(0, expected));
  const hasOnCallBot = hasUpgradeEffect(state, "practice_oncall_bot");
  const lossPct =
    incidentCount > 0 && !hasOnCallBot
      ? Math.min(
          ACT23_TUNING.offline.maxOfflineUserLossPct,
          incidentCount * ACT23_TUNING.offline.incidentUserLossPct,
        )
      : 0;
  const usersLost = Math.floor(state.product.users * lossPct);
  const unreadCount = Math.max(
    1,
    Math.round((clampedSec / SECONDS_PER_MINUTE) * ACT23_TUNING.offline.baseUnreadPerMinute),
  );
  const autoRolledBack = incidentCount > 0 && hasOnCallBot;
  const agent = computeOfflineAgentReport(state, clampedSec, incidentCount, autoRolledBack);
  return {
    clampedSec,
    dollarsEarned,
    incidentCount,
    autoRolledBack,
    usersLost,
    unreadCount,
    ...(agent !== null ? { agent } : {}),
  };
}

function offlineSquawkVariant(
  summary: OfflineCatchupSummary,
): "clean" | "bot_handled" | "unhandled_incidents" {
  if (summary.incidentCount <= 0) return "clean";
  return summary.autoRolledBack ? "bot_handled" : "unhandled_incidents";
}

/**
 * Pure offline progress & On-Call Bot catch-up (spec-v1.md §5, §6a).
 * Caps offline duration at 8 h, accrues reduced-rate passive revenue, resolves offline incidents
 * cleanly with 0 user loss when On-Call Bot is owned, and posts the Squawk catch-up digest.
 */
export function applyOfflineCatchup(state: GameState, offlineSec: Seconds): OfflineCatchupResult {
  const summary = computeOfflineSummary(state, offlineSec);
  const agentBonus = summary.agent?.cashEarned ?? dollars(0);
  const totalEarned = addDollars(summary.dollarsEarned, agentBonus);
  const updated = syncDerivedEconomy({
    ...state,
    currencies: {
      ...state.currencies,
      dollars: addDollars(state.currencies.dollars, totalEarned),
    },
    product: {
      ...state.product,
      users: users(Math.max(0, state.product.users - summary.usersLost)),
    },
    stats: {
      ...state.stats,
      offlineCatchupsClaimed: state.stats.offlineCatchupsClaimed + 1,
    },
  });
  const sq = triggerSquawk(
    updated,
    { kind: "offline_catchup", variant: offlineSquawkVariant(summary) },
    {
      unread: summary.unreadCount,
      incidents: summary.incidentCount,
      usersLost: summary.usersLost,
      arr: `$${String(Math.round(totalEarned))}`,
    },
  );
  const withSticker =
    summary.agent !== undefined && summary.agent !== null
      ? mergeResult(sq.events, maybeGrantOfflineApologySticker(sq.state, summary.agent.apologies))
      : sq;
  return { ...withSticker, summary };
}
