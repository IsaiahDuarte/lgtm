import { assertNever } from "./assert";
import type { Command } from "./commands";
import { buyAllAffordable, buyUpgrade, selectModel, toggleFeature } from "./economy/upgrades";
import { commitHunks } from "./editor/commit";
import { resolveMergeConflict } from "./editor/merge-conflict";
import { acceptHunk, promptCode, tapThinkingBubble } from "./editor/prompt";
import {
  bossTapLine,
  chooseFinaleEnding,
  enterEndlessMode,
  startBossById,
  triggerBossAction,
} from "./events/bosses";
import { advanceChallengeOnPrompt } from "./events/challenges";
import { tapGoldenPrompt, triggerFlowState } from "./events/events";
import { incidentChooseResolution, incidentTapLogLine } from "./events/incidents";
import { fixBouncedPr, manualAdvancePr, openPullRequest } from "./pipeline/pipeline";
import { advanceToAct2 } from "./progression/acts";
import { dismissTip, jobHop, updateSetting } from "./progression/job-hop";
import { completeTutorialIntro, dismissTutorialStep, resetTutorial } from "./progression/tutorial";
import {
  reviewMarkClean,
  reviewQueuedHunk,
  reviewStepLine,
  reviewTapLine,
  skimHunk,
  startReviewHunk,
} from "./review/review";
import {
  answerDm,
  dismissBanner,
  markAllChannelsRead,
  markChannelRead,
} from "./squawk/squawk-actions";
import type { GameState } from "./state";
import { mergeResult } from "./step-result";
import type { StepResult } from "./step-result";
import { dispatchV6, isV6Command } from "./v6/dispatch-v6";
import type { V6Command } from "./v6/dispatch-v6";
import { dispatchV9, isV9Command } from "./v9/dispatch-v9";
import type { V9Command } from "./v9/dispatch-v9";

export type NonTickCommand = Exclude<Command, { readonly type: "Tick" }>;

type CoreLoopAction = Extract<
  NonTickCommand,
  | { readonly type: "Prompt" }
  | { readonly type: "AcceptHunk" }
  | { readonly type: "ReviewStepLine" }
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
  NonTickCommand,
  | { readonly type: "JobHop" }
  | { readonly type: "AdvanceToAct2" }
  | { readonly type: "StartBoss" }
  | { readonly type: "TriggerBossAction" }
  | { readonly type: "BossTapLine" }
  | { readonly type: "ChooseFinaleEnding" }
  | { readonly type: "EnterEndlessMode" }
  | { readonly type: "TapThinkingBubble" }
  | { readonly type: "ResolveMergeConflict" }
>;

type TutorialSettingsCommand = Extract<
  NonTickCommand,
  | { readonly type: "DismissTip" }
  | { readonly type: "CompleteTutorialIntro" }
  | { readonly type: "DismissTutorialStep" }
  | { readonly type: "ResetTutorial" }
  | { readonly type: "UpdateSetting" }
  | { readonly type: "ToggleFeature" }
>;

type MetaCommand = Exclude<
  NonTickCommand,
  CoreLoopAction | V1ProgressionCommand | TutorialSettingsCommand | V6Command | V9Command
>;

function dispatchManualPrompt(state: GameState, laneIndex: number | undefined): StepResult {
  const prompted = promptCode(state, laneIndex);
  if (!prompted.events.some((event) => event.type === "HunkStreamed")) return prompted;
  return mergeResult(prompted.events, advanceChallengeOnPrompt(prompted.state));
}

function dispatchCoreLoopAction(state: GameState, command: CoreLoopAction): StepResult {
  switch (command.type) {
    case "Prompt":
      return dispatchManualPrompt(state, command.laneIndex);
    case "AcceptHunk":
      return acceptHunk(state, command.hunkId);
    case "ReviewStepLine":
      return reviewStepLine(state, command.hunkId);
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
    case "BossTapLine":
      return bossTapLine(state, command.lineIndex);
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

function markDryCueShown(state: GameState): StepResult {
  if (state.model.dryCueShown) return { state, events: [] };
  return { state: { ...state, model: { ...state.model, dryCueShown: true } }, events: [] };
}

function dispatchTutorialOrSettings(
  state: GameState,
  command: TutorialSettingsCommand,
): StepResult {
  switch (command.type) {
    case "DismissTip":
      return dismissTip(state, command.tipId);
    case "CompleteTutorialIntro":
      return completeTutorialIntro(state);
    case "DismissTutorialStep":
      return dismissTutorialStep(state, command.stepId);
    case "ResetTutorial":
      return resetTutorial(state);
    case "UpdateSetting":
      return updateSetting(state, command.patch);
    case "ToggleFeature":
      return toggleFeature(state, command.feature, command.enabled);
    default:
      return assertNever(command);
  }
}

function dispatchMetaCommand(state: GameState, command: MetaCommand): StepResult {
  switch (command.type) {
    case "SelectModel":
      return selectModel(state, command.modelId);
    case "MarkDryCueShown":
      return markDryCueShown(state);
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
    default:
      return assertNever(command);
  }
}

function isCoreLoopAction(command: NonTickCommand): command is CoreLoopAction {
  return (
    command.type === "Prompt" ||
    command.type === "AcceptHunk" ||
    command.type === "ReviewStepLine" ||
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

function isV1ProgressionCommand(
  command: Exclude<NonTickCommand, CoreLoopAction>,
): command is V1ProgressionCommand {
  return (
    command.type === "JobHop" ||
    command.type === "AdvanceToAct2" ||
    command.type === "StartBoss" ||
    command.type === "TriggerBossAction" ||
    command.type === "BossTapLine" ||
    command.type === "ChooseFinaleEnding" ||
    command.type === "EnterEndlessMode" ||
    command.type === "TapThinkingBubble" ||
    command.type === "ResolveMergeConflict"
  );
}

function isTutorialSettingsCommand(
  command: Exclude<NonTickCommand, CoreLoopAction | V1ProgressionCommand | V6Command | V9Command>,
): command is TutorialSettingsCommand {
  return (
    command.type === "DismissTip" ||
    command.type === "CompleteTutorialIntro" ||
    command.type === "DismissTutorialStep" ||
    command.type === "ResetTutorial" ||
    command.type === "UpdateSetting" ||
    command.type === "ToggleFeature"
  );
}

/** Dispatches every non-Tick player command cleanly into its owning core subsystem. */
export function dispatchCommand(state: GameState, command: NonTickCommand): StepResult {
  if (isV9Command(command)) return dispatchV9(state, command);
  if (isV6Command(command)) return dispatchV6(state, command);
  if (isCoreLoopAction(command)) return dispatchCoreLoopAction(state, command);
  if (isV1ProgressionCommand(command)) return dispatchV1ProgressionCommand(state, command);
  if (isTutorialSettingsCommand(command)) return dispatchTutorialOrSettings(state, command);
  return dispatchMetaCommand(state, command);
}
