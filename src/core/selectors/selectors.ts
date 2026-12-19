import { invariant } from "../assert";
import { ALL_UPGRADES, getUpgradeCopy } from "../content/catalog";
import type { V1UpgradeDef } from "../content/catalog";
import { CORE_TUNING } from "../content/events";
import type { UpgradeCopyDef } from "../content/schemas";
import type { UpgradeCategory } from "../domain-types";
import { canAffordUpgrade, isUpgradeUnlocked } from "../economy/upgrades";
import { hunksNeededForNextCommit } from "../editor/commit";
import { projectedTicketHunkProgress } from "../editor/prompt";
import { getAvailableBossIds as selectAvailableBossIds } from "../events/boss-availability";
import {
  effectiveAgentQueueCap,
  effectiveBugChance,
  effectiveCiCoverage,
  effectiveComboMultiplier,
  effectiveDollarsPerSec,
  effectiveFlowDurationSec,
  effectiveHunkCredit,
  effectiveLgtmStreakMultiplier,
  effectiveLinesPerHunk,
  effectiveLinesPerReviewTap,
  effectivePromptPower,
  effectivePromptTokenCost,
  effectiveResumeMultiplier,
  effectiveServerCapacity,
  effectiveSkimAccuracy,
  effectiveStreamDurationSec,
  effectiveTokenCap,
  effectiveTokenRefillPerSec,
  effectiveTokensPerSec,
  estimatedHunksRemaining,
  formatUpgradeEffect,
  getUpgradeLevel,
  hasUpgradeEffect,
  hunkAcceptBountyDollars,
  incidentHazardPerMin,
  upgradeCost,
} from "../formulas";
import {
  effectiveAiReviewTokenCost,
  effectiveAutoScanChance,
  effectiveCareerXp as selectEffectiveCareerXp,
  effectiveShipRewards,
  effectiveSkimDurationSec,
} from "../formulas-v1";
import { getTicketDef } from "../progression/tickets";
import { isTutorialIntroCompleted as selectTutorialIntroCompleted } from "../progression/tutorial";
import type { GameState } from "../state";
import { dollars } from "../units";
import type { Dollars, Ratio, Seconds, Tokens, Users, Xp } from "../units";

const SECONDS_PER_MINUTE = 60;

/** Projected payout preview for the currently active sprint ticket. */
export interface ActiveTicketPreview {
  readonly usersGained: Users;
  readonly dollarsPerMin: Dollars;
  readonly isFridayDeploy: boolean;
}

/** Read-only derived stats snapshot consumed by UI panels and balance sim. */
export interface DerivedStatsSnapshot {
  readonly tokenCap: Tokens;
  readonly tokenRefillPerSec: Tokens;
  readonly promptTokenCost: Tokens;
  readonly aiReviewTokenCost: Tokens;
  readonly reviewTokenCost: Tokens;
  readonly linesPerHunk: number;
  readonly linesPerReviewTap: number;
  readonly streamDurationSec: Seconds;
  readonly bugChance: Ratio;
  readonly skimAccuracy: Ratio;
  readonly autoScanChance: Ratio;
  readonly skimDurationSec: Seconds;
  readonly lgtmBountyDollars: Dollars;
  readonly lgtmStreak: number;
  readonly lgtmStreakMultiplier: number;
  readonly reviewBountyDollars: Dollars;
  readonly ciCoverage: Ratio;
  readonly serverCapacity: Users;
  readonly dollarsPerSec: Dollars;
  readonly incidentHazardPerMin: number;
  readonly flowDurationSec: Seconds;
  readonly hasBugSense: boolean;
  readonly isOverloaded: boolean;
  readonly activeTicketPreview: ActiveTicketPreview | null;
  readonly comboCount: number;
  readonly comboMultiplier: number;
  readonly bestCombo: number;
  readonly hunkCredit: number;
  readonly estimatedHunksRemaining: number;
  readonly agentQueueCap: number;
  readonly resumeMultiplier: number;
  readonly layoffBlitzRemainingSec: Seconds;
  readonly tokensPerSec?: number;
  readonly promptPower?: number;
}

/** Presentation-ready upgrade list row ordered affordable-first (spec-v1.md §4). */
export interface UpgradeListEntry {
  readonly def: V1UpgradeDef;
  readonly copy: UpgradeCopyDef;
  readonly formattedEffectText: string;
  readonly currentLevel: number;
  readonly nextCost: number | null;
  readonly unlocked: boolean;
  readonly affordable: boolean;
  readonly maxed: boolean;
}

function selectActiveTicketPreview(state: GameState): ActiveTicketPreview | null {
  if (state.sprint.activeTicketId === null) return null;
  const ticket = getTicketDef(state.sprint.activeTicketId);
  const rewards = effectiveShipRewards(state, ticket);
  const dollarsPerMin = dollars(
    (rewards.arrGained / CORE_TUNING.economy.secondsPerGameYear) * SECONDS_PER_MINUTE,
  );
  return {
    usersGained: rewards.usersGained,
    dollarsPerMin,
    isFridayDeploy: rewards.isFridayDeploy,
  };
}

/** Computes a complete read-only snapshot of derived simulation stats for UI and sim tools. */
export function getDerivedStats(state: GameState): DerivedStatsSnapshot {
  const serverCapacity = effectiveServerCapacity(state);
  const reviewTokenCost = effectiveAiReviewTokenCost(state);
  return {
    tokenCap: effectiveTokenCap(state),
    tokenRefillPerSec: effectiveTokenRefillPerSec(state),
    promptTokenCost: effectivePromptTokenCost(state),
    aiReviewTokenCost: reviewTokenCost,
    reviewTokenCost,
    linesPerHunk: effectiveLinesPerHunk(state),
    linesPerReviewTap: effectiveLinesPerReviewTap(state),
    streamDurationSec: effectiveStreamDurationSec(state),
    bugChance: effectiveBugChance(state),
    skimAccuracy: effectiveSkimAccuracy(state),
    autoScanChance: effectiveAutoScanChance(state),
    skimDurationSec: effectiveSkimDurationSec(state),
    lgtmBountyDollars: hunkAcceptBountyDollars(state, true),
    lgtmStreak: state.stats.lgtmStreak,
    lgtmStreakMultiplier: effectiveLgtmStreakMultiplier(state),
    reviewBountyDollars: hunkAcceptBountyDollars(state, false),
    ciCoverage: effectiveCiCoverage(state),
    serverCapacity,
    dollarsPerSec: effectiveDollarsPerSec(state),
    incidentHazardPerMin: incidentHazardPerMin(state),
    flowDurationSec: effectiveFlowDurationSec(state),
    hasBugSense: hasUpgradeEffect(state, "bug_sense"),
    isOverloaded: state.product.users > serverCapacity,
    activeTicketPreview: selectActiveTicketPreview(state),
    comboCount: state.editor.comboCount,
    comboMultiplier: effectiveComboMultiplier(state),
    bestCombo: state.stats.bestCombo,
    hunkCredit: effectiveHunkCredit(state),
    estimatedHunksRemaining: estimatedHunksRemaining(state),
    agentQueueCap: effectiveAgentQueueCap(state),
    resumeMultiplier: effectiveResumeMultiplier(state),
    layoffBlitzRemainingSec: state.events.layoffBlitzRemainingSec,
    tokensPerSec: effectiveTokensPerSec(state),
    promptPower: effectivePromptPower(state),
  };
}

function buildUpgradeEntry(state: GameState, def: V1UpgradeDef): UpgradeListEntry {
  const copy = getUpgradeCopy(def.id);
  invariant(copy !== undefined, `Missing upgrade copy for "${def.id}"`);
  const currentLevel = getUpgradeLevel(state, def);
  const maxed = currentLevel >= def.maxLevel;
  const unlocked = isUpgradeUnlocked(state, def);
  const affordable = canAffordUpgrade(state, def);
  const nextCost = maxed ? null : upgradeCost(def, currentLevel);
  const formattedEffectText = copy.effectText.replace("{{effect}}", formatUpgradeEffect(def));
  return { def, copy, formattedEffectText, currentLevel, nextCost, unlocked, affordable, maxed };
}

function sortOrderRank(entry: UpgradeListEntry): number {
  if (entry.affordable) return 0;
  if (entry.unlocked && !entry.maxed) return 1;
  if (!entry.unlocked) return 2;
  return 3;
}

/** Returns all V1 upgrades in a category sorted affordable-first, then cheapest next cost. */
export function getUpgradeListForCategory(
  state: GameState,
  category: UpgradeCategory,
): readonly UpgradeListEntry[] {
  const entries = ALL_UPGRADES.filter((def) => def.category === category).map((def) =>
    buildUpgradeEntry(state, def),
  );
  return [...entries].sort((a, b) => {
    const rankDiff = sortOrderRank(a) - sortOrderRank(b);
    if (rankDiff !== 0) return rankDiff;
    const costA = a.nextCost ?? Number.POSITIVE_INFINITY;
    const costB = b.nextCost ?? Number.POSITIVE_INFINITY;
    return costA - costB;
  });
}

/** Returns the recommended next purchase for the Quick-Buy button under the editor (spec-v1.md §4). */
export function getNextBuyRecommendation(state: GameState): UpgradeListEntry | null {
  const all = ALL_UPGRADES.map((def) => buildUpgradeEntry(state, def)).filter(
    (entry) => entry.unlocked && !entry.maxed,
  );
  const affordable = all
    .filter((entry) => entry.affordable)
    .sort((a, b) => {
      if (a.def.changesPlay !== b.def.changesPlay) return a.def.changesPlay ? -1 : 1;
      return (a.nextCost ?? 0) - (b.nextCost ?? 0);
    });
  if (affordable[0] !== undefined) {
    return affordable[0];
  }
  const upcomingTools = all
    .filter((entry) => entry.def.category === "tools")
    .sort(
      (a, b) => (a.nextCost ?? Number.POSITIVE_INFINITY) - (b.nextCost ?? Number.POSITIVE_INFINITY),
    );
  return upcomingTools[0] ?? all[0] ?? null;
}

/** Returns true when the player has enough tokens and the active ticket still needs hunks. */
export function canPrompt(state: GameState): boolean {
  return (
    state.sprint.activeTicketId !== null &&
    projectedTicketHunkProgress(state) < state.sprint.hunksRequiredForTicket &&
    state.currencies.tokens >= effectivePromptTokenCost(state)
  );
}

/** Lists boss IDs eligible to start via StartBoss (including earlier-act bosses & 2nd ending). */
export function getAvailableBossIds(state: GameState): readonly string[] {
  return selectAvailableBossIds(state);
}

/** Returns true when first-PR onboarding intro is done (or player is an Act 2+ / shipped veteran). */
export function isTutorialIntroCompleted(state: GameState): boolean {
  return selectTutorialIntroCompleted(state);
}

export { effectiveLinesPerReviewTap };

/** Returns monotonic career XP for promotion gating (never drops when spending XP on upgrades). */
export function effectiveCareerXp(state: GameState): Xp {
  return selectEffectiveCareerXp(state);
}

/** Returns true when the Flow State coffee mug is full and not already active. */
export function canTriggerFlow(state: GameState): boolean {
  return state.flow.meter >= 1 && state.flow.activeRemainingSec <= 0;
}

/**
 * Returns true when the player is in dead time (spec-v1.md §8):
 * cannot prompt, empty review queue, no active/pending hunks, no ready commit,
 * no manual PR taps waiting, and no active chaotic event.
 */
export function isDeadTime(state: GameState): boolean {
  if (canPrompt(state)) return false;
  if (state.reviewQueue.length > 0) return false;
  if (state.events.activeEvent !== null) return false;
  const ticketNeedsMoreCommits =
    state.sprint.hunksCommittedInTicket < state.sprint.hunksRequiredForTicket;
  if (
    ticketNeedsMoreCommits &&
    state.editor.hunksAcceptedSinceLastCommit >= hunksNeededForNextCommit(state)
  ) {
    return false;
  }
  const hasInteractiveHunk = state.editor.hunks.some(
    (hunk) =>
      hunk.status === "streaming" || hunk.status === "pending" || hunk.status === "reviewing",
  );
  if (hasInteractiveHunk) return false;
  const hasActionablePr = state.pipeline.pullRequests.some(
    (pr) =>
      pr.status === "waiting_manual" ||
      (pr.status === "bounced" &&
        state.currencies.tokens >= CORE_TUNING.pipeline.bouncedPrFixTokenCost),
  );
  return !hasActionablePr;
}
