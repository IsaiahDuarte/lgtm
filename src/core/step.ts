import { assertNever } from "./assert";
import type { Command } from "./commands";
import { tickEconomy } from "./economy/income";
import { buyAllAffordable, buyUpgrade, selectModel, toggleFeature } from "./economy/upgrades";
import { commitHunks } from "./editor/commit";
import { acceptHunk, promptCode, tickEditorStreaming } from "./editor/prompt";
import type { DomainEvent } from "./events";
import { tapGoldenPrompt, tickEvents, triggerFlowState } from "./events/events";
import { incidentChooseResolution, incidentTapLogLine } from "./events/incidents";
import { fixBouncedPr, manualAdvancePr, openPullRequest, tickPipeline } from "./pipeline/pipeline";
import { dismissTip, jobHop, updateSetting } from "./progression/job-hop";
import {
  reviewMarkClean,
  reviewQueuedHunk,
  reviewTapLine,
  skimHunk,
  startReviewHunk,
} from "./review/review";
import { isDeadTime } from "./selectors/selectors";
import { answerDm, dismissBanner, markChannelRead, triggerSquawk } from "./squawk/squawk";
import { DAY_DURATION_SEC } from "./state";
import type { GameState } from "./state";
import { reject } from "./step-result";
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
  const pipeRes = tickPipeline(streamed, dt);
  events.push(...pipeRes.events);

  const eventsRes = tickEvents(pipeRes.state, dt);
  events.push(...eventsRes.events);

  return { state: eventsRes.state, events };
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

type MetaCommand = Exclude<Command, CoreLoopCommand>;

function isCoreLoopCommand(command: Command): command is CoreLoopCommand {
  switch (command.type) {
    case "Tick":
    case "Prompt":
    case "AcceptHunk":
    case "StartReviewHunk":
    case "ReviewTapLine":
    case "ReviewMarkClean":
    case "SkimHunk":
    case "ReviewQueuedHunk":
    case "CommitHunks":
    case "OpenPullRequest":
    case "ManualAdvancePr":
    case "FixBouncedPr":
      return true;
    case "SelectModel":
    case "BuyUpgrade":
    case "BuyAllAffordable":
    case "TriggerFlowState":
    case "TapGoldenPrompt":
    case "IncidentTapLogLine":
    case "IncidentChooseResolution":
    case "SquawkMarkChannelRead":
    case "SquawkDismissBanner":
    case "SquawkAnswerDm":
    case "DismissTip":
    case "UpdateSetting":
    case "ToggleFeature":
    case "JobHop":
      return false;
    default:
      return assertNever(command);
  }
}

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
    case "JobHop":
      return jobHop(state, command.perkId);
    default:
      return assertNever(command);
  }
}

/**
 * Pure total state transition function: the single entry point for all game state updates.
 * Randomness is drawn exclusively from `state.rng` via `drawFrom()` so no external RNG can drift.
 */
export function step(state: GameState, command: Command): StepResult {
  return isCoreLoopCommand(command)
    ? dispatchCoreLoop(state, command)
    : dispatchMetaCommand(state, command);
}
