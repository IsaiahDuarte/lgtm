import type { Command } from "../../src/core/commands";
import { BUG_TYPES } from "../../src/core/content/bugs";
import { CORE_TUNING } from "../../src/core/content/events";
import type { EditorHunk } from "../../src/core/domain-types";
import { hunksNeededForNextCommit } from "../../src/core/editor/commit";
import { effectiveLinesPerHunk, hasUpgradeEffect } from "../../src/core/formulas";
import {
  effectiveAiReviewTokenCost,
  effectiveMaxInFlightPrs,
  effectiveSkimDurationSec,
  hasSeniorPerfReview,
} from "../../src/core/formulas-v1";
import { countStoryTicketsShippedInAct } from "../../src/core/progression/acts";
import {
  canPrompt,
  canTriggerFlow,
  effectiveCareerXp,
  getDerivedStats,
} from "../../src/core/selectors/selectors";
import type { GameState } from "../../src/core/state";
import {
  computeCampaignReviewReadSec,
  decideActTransitionCommand,
  decideBossCommand,
  decideMergeConflictCommand,
  decideModelSwitchCommand,
  decideToggleCommand,
} from "./bot-campaign-events";
import type { CampaignBotMemory } from "./bot-campaign-events";
import {
  decideDmCommand,
  decideGoldenPromptCommand,
  decideIncidentCommand,
  decidePrCommand,
  drawBotChance,
} from "./bot-events";
import type { BotMemory } from "./bot-events";
import { pickBestUpgradeCommand } from "./bot-upgrades";
import {
  decideBatchSkimCommand,
  decideEndlessOrgCommand,
  decideEscalationCommand,
  decideOrgSeatCommand,
  decidePlaybookRoutingCommand,
  decidePromptLatchCommand,
  decideTeachOfferCommand,
  shouldCarefulAlwaysReviewHunk,
  shouldCarefulFastAcceptHunk,
} from "./bot-v9";
import type { CampaignPersonalityExtras } from "./campaign-types";
import type { PersonalityConfig } from "./types";

export { createCampaignBotMemory } from "./bot-campaign-events";
export type { CampaignBotMemory } from "./bot-campaign-events";

const QUEUE_REVIEW_MULTIPLIER = 0.85;
const ACT23_SKIM_SHARE_OF_REVIEWS = 0.5;
const REVIEW_STEP_TAP_SEC = 0.48;
const OPENING_UPGRADE_CASH_TARGET = 8;

function canSpotHunkBug(state: GameState, bugType: keyof typeof BUG_TYPES): boolean {
  if (state.clock.act === 1) return true;
  return !BUG_TYPES[bugType].requiresSeniorReview || hasSeniorPerfReview(state);
}

function needsOpeningCash(state: GameState): boolean {
  return (
    state.clock.act === 1 &&
    Object.keys(state.upgrades.tools).length === 0 &&
    state.currencies.dollars < OPENING_UPGRADE_CASH_TARGET
  );
}

function decideReviewingHunk(state: GameState, hunk: EditorHunk, bot: BotMemory): Command {
  bot.busyUntilSec = state.clock.elapsedSec + REVIEW_STEP_TAP_SEC;
  return { type: "ReviewStepLine", hunkId: hunk.id };
}

function choosePendingHunkAction(
  state: GameState,
  hunk: EditorHunk,
  bot: BotMemory,
  config: PersonalityConfig,
): "review" | "lgtm" {
  const existing = bot.hunkChoice[hunk.id];
  if (existing !== undefined) return existing;
  const ev = state.events.activeEvent;
  const goldenActive = ev?.kind === "golden_prompt" && ev.phase === "active";
  const mustReview = config.personality === "careful" && shouldCarefulAlwaysReviewHunk(state, hunk);
  const baseProb =
    state.flow.activeRemainingSec > 0 ? config.flowReviewChance : config.reviewChance;
  const isForemanApproved =
    config.personality === "careful" &&
    state.clock.act === 2 &&
    hunk.handoff?.handoffState === "approved";
  const prob = isForemanApproved ? baseProb * 0.4 : baseProb;
  const choice = !goldenActive && (mustReview || drawBotChance(bot, prob)) ? "review" : "lgtm";
  bot.hunkChoice[hunk.id] = choice;
  return choice;
}

function decidePendingHunk(
  state: GameState,
  hunk: EditorHunk,
  bot: BotMemory,
  config: PersonalityConfig,
): Command {
  const now = state.clock.elapsedSec;
  if (config.personality === "careful" && shouldCarefulFastAcceptHunk(state, hunk)) {
    bot.busyUntilSec = now + config.humanCosts.tapDelaySec;
    return { type: "AcceptHunk", hunkId: hunk.id };
  }
  const choice = choosePendingHunkAction(state, hunk, bot, config);
  const derived = getDerivedStats(state);
  const minTokensForReview = effectiveAiReviewTokenCost(state) + derived.promptTokenCost;
  if (
    choice === "review" &&
    !hunk.reviewedByPlayer &&
    !needsOpeningCash(state) &&
    state.currencies.tokens >= minTokensForReview
  ) {
    if (state.clock.act >= 2 && drawBotChance(bot, ACT23_SKIM_SHARE_OF_REVIEWS)) {
      bot.busyUntilSec = now + effectiveSkimDurationSec(state);
      return { type: "SkimHunk", hunkId: hunk.id };
    }
    bot.busyUntilSec = now + REVIEW_STEP_TAP_SEC;
    return { type: "ReviewStepLine", hunkId: hunk.id };
  }
  bot.busyUntilSec = now + config.humanCosts.tapDelaySec;
  return { type: "AcceptHunk", hunkId: hunk.id };
}

function decideCommitOrPr(
  state: GameState,
  bot: BotMemory,
  config: PersonalityConfig,
): Command | null {
  const now = state.clock.elapsedSec;
  const needsCommits = state.sprint.hunksCommittedInTicket < state.sprint.hunksRequiredForTicket;
  if (
    needsCommits &&
    state.editor.hunksAcceptedSinceLastCommit >= hunksNeededForNextCommit(state)
  ) {
    bot.busyUntilSec = now + config.humanCosts.tapDelaySec;
    return { type: "CommitHunks" };
  }
  const readyForPr =
    state.sprint.activeTicketId !== null &&
    state.sprint.hunksCommittedInTicket >= state.sprint.hunksRequiredForTicket &&
    state.pipeline.pullRequests.length < effectiveMaxInFlightPrs(state);
  if (readyForPr) {
    bot.busyUntilSec = now + config.humanCosts.tapDelaySec;
    return { type: "OpenPullRequest" };
  }
  return null;
}

function findEmptyLane(state: GameState): number | null {
  for (let lane = 0; lane < state.swarmLaneCount; lane += 1) {
    const busy = state.editor.hunks.some(
      (hunk) =>
        hunk.laneIndex === lane &&
        (hunk.status === "streaming" || hunk.status === "pending" || hunk.status === "reviewing"),
    );
    if (!busy) return lane;
  }
  return null;
}

function decideQueueReview(
  state: GameState,
  bot: BotMemory,
  config: PersonalityConfig,
): Command | null {
  const item = state.reviewQueue[0];
  if (item === undefined) return null;
  const outOfTokens = state.currencies.tokens < getDerivedStats(state).promptTokenCost;
  if (config.queueMode === "empty_tokens_only" && !outOfTokens) return null;
  if (config.queueMode === "rate_limit" && canPrompt(state)) return null;

  const readSec =
    computeCampaignReviewReadSec(
      state,
      Math.min(item.lines.length, effectiveLinesPerHunk(state)),
      config,
    ) * QUEUE_REVIEW_MULTIPLIER;
  bot.busyUntilSec = state.clock.elapsedSec + readSec;
  if (item.bug === null || !canSpotHunkBug(state, item.bug.bugType)) {
    return { type: "ReviewQueuedHunk", itemId: item.id, lineIndex: null };
  }
  const accuracy = hasUpgradeEffect(state, "bug_sense")
    ? config.bugSenseAccuracy
    : config.reviewBugAccuracy;
  const lineIndex = drawBotChance(bot, accuracy) ? item.bug.lineIndex : null;
  return { type: "ReviewQueuedHunk", itemId: item.id, lineIndex };
}

function decideEditorLoop(
  state: GameState,
  bot: BotMemory,
  config: PersonalityConfig,
): Command | null {
  if (canTriggerFlow(state) && state.currencies.tokens >= getDerivedStats(state).promptTokenCost) {
    bot.busyUntilSec = state.clock.elapsedSec + config.humanCosts.tapDelaySec;
    return { type: "TriggerFlowState" };
  }
  if (!state.upgrades.toggles.yoloMode) {
    const batchSkimCmd = decideBatchSkimCommand(state, bot, config);
    if (batchSkimCmd !== null) return batchSkimCmd;
    const escalatedIds = new Set(
      state.v9.org.escalations.map((item) => item.hunkId).filter((id): id is string => id !== null),
    );
    const pending = state.editor.hunks.find(
      (hunk) => hunk.status === "pending" && !escalatedIds.has(hunk.id),
    );
    if (pending !== undefined && state.clock.act < 3) {
      return decidePendingHunk(state, pending, bot, config);
    }
  }
  const latchCmd = decidePromptLatchCommand(state, bot, config);
  if (latchCmd !== null) return latchCmd;

  const emptyLane = findEmptyLane(state);
  if (emptyLane !== null && !state.v9.promptLatchActive && canPrompt(state)) {
    bot.busyUntilSec = state.clock.elapsedSec + config.humanCosts.tapDelaySec;
    return emptyLane === 0 ? { type: "Prompt" } : { type: "Prompt", laneIndex: emptyLane };
  }
  return decideDmCommand(state, bot, config) ?? decideQueueReview(state, bot, config);
}

function shouldSaveXpForPromotion(state: GameState): boolean {
  return (
    state.clock.act === 1 &&
    countStoryTicketsShippedInAct(state, 1) >= CORE_TUNING.economy.act1CompletionTickets &&
    effectiveCareerXp(state) < CORE_TUNING.economy.act1PromotionXpRequired
  );
}

/** Chooses the next human-paced Command across Acts 1-3 (bosses, conflicts, Job Hop, toggles, finale). */
export function decideCampaignCommand(
  state: GameState,
  mem: CampaignBotMemory,
  config: PersonalityConfig,
  extras: CampaignPersonalityExtras,
): Command | null {
  if (state.events.activeEvent?.kind === "incident") {
    return decideIncidentCommand(state, state.events.activeEvent, mem.base, config);
  }
  if (state.boss !== null) return decideBossCommand(state, state.boss, mem, config, extras);
  if (state.mergeConflict !== null) return decideMergeConflictCommand(state, mem, config, extras);
  if (state.clock.elapsedSec < mem.base.busyUntilSec) return null;

  const transition =
    decideActTransitionCommand(state, mem, config, extras) ??
    decideModelSwitchCommand(state, mem, config) ??
    decideToggleCommand(state, mem, config, extras) ??
    decideGoldenPromptCommand(state, mem.base, config) ??
    decideTeachOfferCommand(state, mem.base, mem.base.v9, config) ??
    decideOrgSeatCommand(state, mem.base, config) ??
    decidePlaybookRoutingCommand(state, mem.base, config) ??
    decideEscalationCommand(state, mem.base, mem.base.v9, config) ??
    decideEndlessOrgCommand(state, mem.base, mem.base.v9, config);
  if (transition !== null) return transition;

  const reviewing = state.editor.hunks.find((hunk) => hunk.status === "reviewing");
  if (reviewing !== undefined) return decideReviewingHunk(state, reviewing, mem.base);

  const upgradeCmd = pickBestUpgradeCommand(state, config, {
    skipSkills: shouldSaveXpForPromotion(state),
    minGameChangerWeight: extras.minGameChangerWeight,
    allowAffordableGameChangers: state.clock.act >= 2,
  });
  if (upgradeCmd !== null) {
    mem.base.busyUntilSec = state.clock.elapsedSec + config.humanCosts.tapDelaySec;
    return upgradeCmd;
  }
  return (
    decideCommitOrPr(state, mem.base, config) ??
    decidePrCommand(state, mem.base, config) ??
    decideEditorLoop(state, mem.base, config)
  );
}
