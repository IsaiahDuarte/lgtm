import type { Command } from "../../src/core/commands";
import { CORE_TUNING } from "../../src/core/content/events";
import type { EditorHunk } from "../../src/core/domain-types";
import { hunksNeededForNextCommit } from "../../src/core/editor/commit";
import { effectiveLinesPerHunk, hasUpgradeEffect, sumUpgradeEffect } from "../../src/core/formulas";
import { createRngState } from "../../src/core/rng";
import { canPrompt, canTriggerFlow, getDerivedStats } from "../../src/core/selectors/selectors";
import type { GameState } from "../../src/core/state";
import {
  decideDmCommand,
  decideGoldenPromptCommand,
  decideIncidentCommand,
  decidePrCommand,
  drawBotChance,
} from "./bot-events";
import type { BotMemory } from "./bot-events";
import { pickBestUpgradeCommand } from "./bot-upgrades";
import type { PersonalityConfig } from "./types";

export type { BotMemory } from "./bot-events";

const BOT_SEED_MIX = 0x51a7_3319;
const QUEUE_REVIEW_MULTIPLIER = 0.85;
const BUG_SENSE_SPEED_BONUS = 0.15;

/** Creates deterministic bot memory seeded independently of core state.rng. */
export function createBotMemory(seed: number): BotMemory {
  return {
    rngState: createRngState((seed ^ BOT_SEED_MIX) >>> 0),
    busyUntilSec: 0,
    seenGoldenPromptId: null,
    goldenReactAtSec: 0,
    seenIncidentId: null,
    incidentNextActionAtSec: 0,
    incidentDecoyPending: false,
    seenDmId: null,
    dmReactAtSec: 0,
    seenPrActionAtSec: {},
    hunkChoice: {},
    reviewReadyAtSec: {},
  };
}

function computeReviewReadSec(
  state: GameState,
  lineCount: number,
  config: PersonalityConfig,
): number {
  const costs = config.humanCosts;
  const speedBoost =
    sumUpgradeEffect(state, "review_speed_pct") +
    (hasUpgradeEffect(state, "bug_sense") ? BUG_SENSE_SPEED_BONUS : 0);
  const raw = (costs.reviewBaseSec + costs.reviewPerLineSec * lineCount) / (1 + speedBoost);
  return Math.min(costs.reviewMaxSec, Math.max(costs.reviewMinSec, raw));
}

function decideReviewingHunkCommand(
  state: GameState,
  hunk: EditorHunk,
  bot: BotMemory,
  config: PersonalityConfig,
): Command | null {
  const now = state.clock.elapsedSec;
  if (now < (bot.reviewReadyAtSec[hunk.id] ?? now)) return null;
  bot.busyUntilSec = now + config.humanCosts.tapDelaySec;
  if (hunk.bug === null) return { type: "ReviewMarkClean", hunkId: hunk.id };
  const accuracy = hasUpgradeEffect(state, "bug_sense")
    ? config.bugSenseAccuracy
    : config.reviewBugAccuracy;
  return drawBotChance(bot, accuracy)
    ? { type: "ReviewTapLine", hunkId: hunk.id, lineIndex: hunk.bug.lineIndex }
    : { type: "ReviewMarkClean", hunkId: hunk.id };
}

function decidePendingHunkCommand(
  state: GameState,
  hunk: EditorHunk,
  bot: BotMemory,
  config: PersonalityConfig,
): Command {
  const now = state.clock.elapsedSec;
  let choice = bot.hunkChoice[hunk.id];
  if (choice === undefined) {
    const ev = state.events.activeEvent;
    const goldenActive = ev?.kind === "golden_prompt" && ev.phase === "active";
    const prob = state.flow.activeRemainingSec > 0 ? config.flowReviewChance : config.reviewChance;
    choice = !goldenActive && drawBotChance(bot, prob) ? "review" : "lgtm";
    bot.hunkChoice[hunk.id] = choice;
  }
  if (choice === "review" && !hunk.reviewedByPlayer) {
    const readSec = computeReviewReadSec(
      state,
      Math.min(hunk.lines.length, effectiveLinesPerHunk(state)),
      config,
    );
    bot.reviewReadyAtSec[hunk.id] = now + readSec;
    bot.busyUntilSec = now + readSec;
    return { type: "StartReviewHunk", hunkId: hunk.id };
  }
  bot.busyUntilSec = now + config.humanCosts.tapDelaySec;
  return { type: "AcceptHunk", hunkId: hunk.id };
}

function decideCommitOrOpenPrCommand(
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
    state.pipeline.pullRequests.length < CORE_TUNING.pipeline.initialMaxInFlightPrs;
  if (readyForPr) {
    bot.busyUntilSec = now + config.humanCosts.tapDelaySec;
    return { type: "OpenPullRequest" };
  }
  return null;
}

function decideQueueReviewCommand(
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
    computeReviewReadSec(state, Math.min(item.lines.length, effectiveLinesPerHunk(state)), config) *
    QUEUE_REVIEW_MULTIPLIER;
  bot.busyUntilSec = state.clock.elapsedSec + readSec;
  if (item.bug === null) return { type: "ReviewQueuedHunk", itemId: item.id, lineIndex: null };
  const accuracy = hasUpgradeEffect(state, "bug_sense")
    ? config.bugSenseAccuracy
    : config.reviewBugAccuracy;
  const lineIndex = drawBotChance(bot, accuracy) ? item.bug.lineIndex : null;
  return { type: "ReviewQueuedHunk", itemId: item.id, lineIndex };
}

function decideEditorOrPromptCommand(
  state: GameState,
  bot: BotMemory,
  config: PersonalityConfig,
): Command | null {
  if (canTriggerFlow(state) && state.currencies.tokens >= getDerivedStats(state).promptTokenCost) {
    bot.busyUntilSec = state.clock.elapsedSec + config.humanCosts.tapDelaySec;
    return { type: "TriggerFlowState" };
  }
  const pending = state.editor.hunks.find((hunk) => hunk.status === "pending");
  if (pending !== undefined) return decidePendingHunkCommand(state, pending, bot, config);

  const hasStreaming = state.editor.hunks.some((hunk) => hunk.status === "streaming");
  if (!hasStreaming && canPrompt(state)) {
    bot.busyUntilSec = state.clock.elapsedSec + config.humanCosts.tapDelaySec;
    return { type: "Prompt" };
  }
  return decideDmCommand(state, bot, config) ?? decideQueueReviewCommand(state, bot, config);
}

/** Chooses the next human-paced Command for the current tick, or null while busy/waiting. */
export function decideNextCommand(
  state: GameState,
  bot: BotMemory,
  config: PersonalityConfig,
): Command | null {
  const active = state.events.activeEvent;
  if (active?.kind === "incident") return decideIncidentCommand(state, active, bot, config);
  if (state.clock.elapsedSec < bot.busyUntilSec) return null;

  const gpCmd = decideGoldenPromptCommand(state, bot, config);
  if (gpCmd !== null) return gpCmd;

  const reviewing = state.editor.hunks.find((hunk) => hunk.status === "reviewing");
  if (reviewing !== undefined) return decideReviewingHunkCommand(state, reviewing, bot, config);

  const upgradeCmd = pickBestUpgradeCommand(state, config);
  if (upgradeCmd !== null) {
    bot.busyUntilSec = state.clock.elapsedSec + config.humanCosts.tapDelaySec;
    return upgradeCmd;
  }
  return (
    decideCommitOrOpenPrCommand(state, bot, config) ??
    decidePrCommand(state, bot, config) ??
    decideEditorOrPromptCommand(state, bot, config)
  );
}
