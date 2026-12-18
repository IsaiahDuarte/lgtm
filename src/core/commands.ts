import type {
  FinaleEndingChoice,
  IncidentResolution,
  MergeConflictSide,
  ModelId,
  PerkId,
  ToggleFeatureKey,
  UpgradeCategory,
  UpgradeId,
} from "./domain-types";
import type { SquawkChannelId } from "./squawk-types";
import type { Seconds } from "./units";

/** Type-safe patch for gameplay-affecting settings stored in GameState. */
export interface SettingPatch {
  readonly key: "easyMode";
  readonly value: boolean;
}

/** Discriminated union of every player and simulation input into core.step(). */
export type Command =
  | { readonly type: "Tick"; readonly dt: Seconds }
  | { readonly type: "Prompt"; readonly laneIndex?: number }
  | { readonly type: "AcceptHunk"; readonly hunkId: string }
  | { readonly type: "ReviewStepLine"; readonly hunkId: string }
  | { readonly type: "StartReviewHunk"; readonly hunkId: string }
  | { readonly type: "ReviewTapLine"; readonly hunkId: string; readonly lineIndex: number }
  | { readonly type: "ReviewMarkClean"; readonly hunkId: string }
  | { readonly type: "SkimHunk"; readonly hunkId: string }
  | {
      readonly type: "ReviewQueuedHunk";
      readonly itemId: string;
      readonly lineIndex: number | null;
    }
  | { readonly type: "CommitHunks" }
  | { readonly type: "OpenPullRequest" }
  | { readonly type: "SelectModel"; readonly modelId: ModelId }
  | { readonly type: "ManualAdvancePr"; readonly prId: string }
  | { readonly type: "FixBouncedPr"; readonly prId: string }
  | {
      readonly type: "BuyUpgrade";
      readonly category: UpgradeCategory;
      readonly upgradeId: UpgradeId;
    }
  | { readonly type: "BuyAllAffordable"; readonly category: UpgradeCategory }
  | { readonly type: "TriggerFlowState" }
  | { readonly type: "TapGoldenPrompt" }
  | { readonly type: "IncidentTapLogLine"; readonly lineIndex: number }
  | { readonly type: "IncidentChooseResolution"; readonly resolution: IncidentResolution }
  | { readonly type: "SquawkMarkChannelRead"; readonly channelId: SquawkChannelId }
  | { readonly type: "SquawkMarkAllRead" }
  | { readonly type: "SquawkDismissBanner"; readonly bannerId: string }
  | { readonly type: "SquawkAnswerDm"; readonly decisionId: string; readonly accept: boolean }
  | { readonly type: "DismissTip"; readonly tipId: string }
  | { readonly type: "CompleteTutorialIntro" }
  | { readonly type: "DismissTutorialStep"; readonly stepId: string }
  | { readonly type: "ResetTutorial" }
  | { readonly type: "UpdateSetting"; readonly patch: SettingPatch }
  | {
      readonly type: "ToggleFeature";
      readonly feature: ToggleFeatureKey;
      readonly enabled: boolean;
    }
  | { readonly type: "JobHop"; readonly perkId: PerkId }
  | { readonly type: "StartBoss"; readonly bossId: string }
  | { readonly type: "TriggerBossAction" }
  | { readonly type: "BossTapLine"; readonly lineIndex: number }
  | { readonly type: "ChooseFinaleEnding"; readonly choice: FinaleEndingChoice }
  | { readonly type: "EnterEndlessMode" }
  | { readonly type: "TapThinkingBubble" }
  | { readonly type: "AdvanceToAct2" }
  | { readonly type: "ResolveMergeConflict"; readonly choice: MergeConflictSide };
