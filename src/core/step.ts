import { assertNever } from "./assert";
import type { Command } from "./commands";
import { tickEconomy } from "./economy/income";
import { buyAllAffordable, buyUpgrade, selectModel, toggleFeature } from "./economy/upgrades";
import { tickAgentAndYolo } from "./editor/automation";
import { commitHunks } from "./editor/commit";
import { resolveMergeConflict } from "./editor/merge-conflict";
import { acceptHunk, promptCode, tapThinkingBubble, tickEditorStreaming } from "./editor/prompt";
import type { DomainEvent } from "./events";
import {
  chooseFinaleEnding,
  enterEndlessMode,
  startBossById,
  tickBoss,
  triggerBossAction,
} from "./events/bosses";
import { tickChallenge } from "./events/challenges";
import { tapGoldenPrompt, tickEvents, triggerFlowState } from "./events/events";
import { incidentChooseResolution, incidentTapLogLine } from "./events/incidents";
import { fixBouncedPr, manualAdvancePr, openPullRequest, tickPipeline } from "./pipeline/pipeline";
import { evaluateAchievements } from "./progression/achievements";
import { advanceToAct2, maybePromoteAct1ToAct2 } from "./progression/acts";
import { dismissTip, jobHop, updateSetting } from "./progression/job-hop";
import {
  reviewMarkClean,
  reviewQueuedHunk,
  reviewTapLine,
  skimHunk,
  startReviewHunk,
} from "./review/review";
import { isDeadTime } from "./selectors/selectors";
import { triggerSquawk } from "./squawk/squawk";
import {
  answerDm,
  dismissBanner,
  markAllChannelsRead,
  markChannelRead,
} from "./squawk/squawk-actions";
import { tickSquawkAmbient } from "./squawk/squawk-ambient";
import { DAY_DURATION_SEC } from "./state";
import type { GameState } from "./state";
import { mergeResult, reject } from "./step-result";
import type { StepResult } from "./step-result";
import { addSeconds, seconds } from "./units";
import type { Seconds } from "./units";

export type { StepResult } from "./step-result";

const GAME_START_BEAT_ID = "game_start_emitted";

function maybeEmitGameStart(state: GameState): StepResult {
  if (state.story.firedBeatIds.includes(GAME_START_BEAT_ID)) {
    return { state, events: [] };
  }
  const marked: GameState = {
    ...state,
    story: { ...state.story, firedBeatIds: [...state.story.firedBeatIds, GAME_START_BEAT_ID] },
  };
  return triggerSquawk(marked, { kind: "game_start" });
}

function advanceClockAndStats(state: GameState, dt: Seconds): GameState {
  const dead = isDeadTime(state);
  return {
    ...state,
    clock: {
      ...state.clock,
      elapsedSec: addSeconds(state.clock.elapsedSec, dt),
      dayTimeSec: seconds((state.clock.dayTimeSec + dt) % DAY_DURATION_SEC),
      tickCount: state.clock.tickCount + 1,
    },
    stats: {
      ...state.stats,
      activeTimeSec: addSeconds(state.stats.activeTimeSec, dt),
      deadTimeSec: dead ? addSeconds(state.stats.deadTimeSec, dt) : state.stats.deadTimeSec,
    },
  };
}

function applyTick(state: GameState, dt: Seconds): StepResult {
  if (!Number.isFinite(dt) || dt <= 0) {
    return reject(state, "Tick", "invalid_dt");
  }
  const events: DomainEvent[] = [];
  const startRes = maybeEmitGameStart(state);
  events.push(...startRes.events);

  const tickedClock = advanceClockAndStats(startRes.state, dt);
  const econRes = tickEconomy(tickedClock, dt);
  events.push(...econRes.events);

  const streamed = tickEditorStreaming(econRes.state, dt);
  const autoRes = tickAgentAndYolo(streamed, dt);
  events.push(...autoRes.events);

  const pipeRes = tickPipeline(autoRes.state, dt);
  events.push(...pipeRes.events);

  const eventsRes = tickEvents(pipeRes.state, dt);
  events.push(...eventsRes.events);
  const chalRes = tickChallenge(eventsRes.state, dt);
  events.push(...chalRes.events);
  const bossRes = tickBoss(chalRes.state, dt);
  events.push(...bossRes.events);
  const squawkRes = tickSquawkAmbient(bossRes.state);
  events.push(...squawkRes.events);
  return { state: squawkRes.state, events };
}

type CoreLoopCommand = Extract<
  Command,
  | { readonly type: "Tick" }
  | { readonly type: "Prompt" }
  | { readonly type: "AcceptHunk" }
  | { readonly type: "StartReviewHunk" }
  | { readonly type: "ReviewTapLine" }
  | { readonly type: "ReviewMarkClean" }
  | { readonly type: "SkimHunk" }
  | { readonly type: "ReviewQueuedHunk" }
  | { readonly type: "CommitHunks" }
  | { readonly type: "OpenPullRequest" }
  | { readonly type: "ManualAdvancePr" }
  | { readonly type: "FixBouncedPr" }
>;

type V1ProgressionCommand = Extract<
  Command,
  | { readonly type: "JobHop" }
  | { readonly type: "AdvanceToAct2" }
  | { readonly type: "StartBoss" }
  | { readonly type: "TriggerBossAction" }
  | { readonly type: "ChooseFinaleEnding" }
  | { readonly type: "EnterEndlessMode" }
  | { readonly type: "TapThinkingBubble" }
  | { readonly type: "ResolveMergeConflict" }
>;

type MetaCommand = Exclude<Command, CoreLoopCommand | V1ProgressionCommand>;

function dispatchCoreLoop(state: GameState, command: CoreLoopCommand): StepResult {
  switch (command.type) {
    case "Tick":
      return applyTick(state, command.dt);
    case "Prompt":
      return promptCode(state, command.laneIndex);
    case "AcceptHunk":
      return acceptHunk(state, command.hunkId);
    case "StartReviewHunk":
      return startReviewHunk(state, command.hunkId);
    case "ReviewTapLine":
      return reviewTapLine(state, command.hunkId, command.lineIndex);
    case "ReviewMarkClean":
      return reviewMarkClean(state, command.hunkId);
    case "SkimHunk":
      return skimHunk(state, command.hunkId);
    case "ReviewQueuedHunk":
      return reviewQueuedHunk(state, command.itemId, command.lineIndex);
    case "CommitHunks":
      return commitHunks(state);
    case "OpenPullRequest":
      return openPullRequest(state);
    case "ManualAdvancePr":
      return manualAdvancePr(state, command.prId);
    case "FixBouncedPr":
      return fixBouncedPr(state, command.prId);
    default:
      return assertNever(command);
  }
}

function dispatchV1ProgressionCommand(state: GameState, command: V1ProgressionCommand): StepResult {
  switch (command.type) {
    case "JobHop":
      return jobHop(state, command.perkId);
    case "AdvanceToAct2":
      return advanceToAct2(state);
    case "TapThinkingBubble":
      return tapThinkingBubble(state);
    case "StartBoss":
      return startBossById(state, command.bossId);
    case "TriggerBossAction":
      return triggerBossAction(state);
    case "ChooseFinaleEnding":
      return chooseFinaleEnding(state, command.choice);
    case "EnterEndlessMode":
      return enterEndlessMode(state);
    case "ResolveMergeConflict":
      return resolveMergeConflict(state, command.choice);
    default:
      return assertNever(command);
  }
}

function dispatchMetaCommand(state: GameState, command: MetaCommand): StepResult {
  switch (command.type) {
    case "SelectModel":
      return selectModel(state, command.modelId);
    case "BuyUpgrade":
      return buyUpgrade(state, command.category, command.upgradeId);
    case "BuyAllAffordable":
      return buyAllAffordable(state, command.category);
    case "TriggerFlowState":
      return triggerFlowState(state);
    case "TapGoldenPrompt":
      return tapGoldenPrompt(state);
    case "IncidentTapLogLine":
      return incidentTapLogLine(state, command.lineIndex);
    case "IncidentChooseResolution":
      return incidentChooseResolution(state, command.resolution);
    case "SquawkMarkChannelRead":
      return markChannelRead(state, command.channelId);
    case "SquawkMarkAllRead":
      return markAllChannelsRead(state);
    case "SquawkDismissBanner":
      return dismissBanner(state, command.bannerId);
    case "SquawkAnswerDm":
      return answerDm(state, command.decisionId, command.accept);
    case "DismissTip":
      return dismissTip(state, command.tipId);
    case "UpdateSetting":
      return updateSetting(state, command.patch);
    case "ToggleFeature":
      return toggleFeature(state, command.feature, command.enabled);
    default:
      return assertNever(command);
  }
}

function isCoreLoopCommand(command: Command): command is CoreLoopCommand {
  return (
    command.type === "Tick" ||
    command.type === "Prompt" ||
    command.type === "AcceptHunk" ||
    command.type === "StartReviewHunk" ||
    command.type === "ReviewTapLine" ||
    command.type === "ReviewMarkClean" ||
    command.type === "SkimHunk" ||
    command.type === "ReviewQueuedHunk" ||
    command.type === "CommitHunks" ||
    command.type === "OpenPullRequest" ||
    command.type === "ManualAdvancePr" ||
    command.type === "FixBouncedPr"
  );
}

function dispatchNonCoreCommand(
  state: GameState,
  command: Exclude<Command, CoreLoopCommand>,
): StepResult {
  switch (command.type) {
    case "JobHop":
    case "AdvanceToAct2":
    case "StartBoss":
    case "TriggerBossAction":
    case "ChooseFinaleEnding":
    case "EnterEndlessMode":
    case "TapThinkingBubble":
    case "ResolveMergeConflict":
      return dispatchV1ProgressionCommand(state, command);
    case "SelectModel":
    case "BuyUpgrade":
    case "BuyAllAffordable":
    case "TriggerFlowState":
    case "TapGoldenPrompt":
    case "IncidentTapLogLine":
    case "IncidentChooseResolution":
    case "SquawkMarkChannelRead":
    case "SquawkMarkAllRead":
    case "SquawkDismissBanner":
    case "SquawkAnswerDm":
    case "DismissTip":
    case "UpdateSetting":
    case "ToggleFeature":
      return dispatchMetaCommand(state, command);
    default:
      return assertNever(command);
  }
}

/**
 * Pure total state transition function: the single entry point for all game state updates.
 * Randomness is drawn exclusively from `state.rng` via `drawFrom()` so no external RNG can drift.
 */
export function step(state: GameState, command: Command): StepResult {
  const result = isCoreLoopCommand(command)
    ? dispatchCoreLoop(state, command)
    : dispatchNonCoreCommand(state, command);
  if (result.events.length === 1 && result.events[0]?.type === "CommandRejected") {
    return result;
  }
  const afterPromo =
    result.state.clock.act === 1 && result.state.currencies.xp > state.currencies.xp
      ? mergeResult(result.events, maybePromoteAct1ToAct2(result.state))
      : result;
  return mergeResult(afterPromo.events, evaluateAchievements(afterPromo.state));
}
