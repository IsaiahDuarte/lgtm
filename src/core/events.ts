import type { Command, CommandRejectionReason, SettingPatch } from "./commands";
import type {
  ActNumber,
  BugCatcher,
  BugKind,
  BugSeverity,
  BugType,
  CareerLevel,
  ChallengeKind,
  GameEndingId,
  IncidentResolution,
  IncidentTier,
  MilestoneId,
  ModelId,
  PerkId,
  PipelineStage,
  TicketId,
  ToggleFeatureKey,
  UpgradeCategory,
  UpgradeId,
} from "./domain-types";
import type { V6DomainEvent } from "./events-v6";
import type { V9DomainEvent } from "./events-v9";
import type { SquawkChannelId } from "./squawk-types";
import type { Arr, Dollars, Lessons, Seconds, Tokens, Users, Xp } from "./units";

export type { V6DomainEvent } from "./events-v6";
export type { V9DomainEvent } from "./events-v9";

/** Typed rejection reasons emitted when a command cannot apply to the current state. */
export type { CommandRejectionReason };

/** MTTR performance tier awarded after resolving an incident. */
export type { IncidentTier };

/** Core (V1-V5 + V6 P0) domain events emitted by core.step(). */
export type CoreDomainEvent =
  | {
      readonly type: "CommandRejected";
      readonly commandType: Command["type"];
      readonly reason: CommandRejectionReason;
    }
  | {
      readonly type: "HunkStreamed";
      readonly hunkId: string;
      readonly ticketId: TicketId;
      readonly lineCount: number;
      readonly tokensSpent?: Tokens;
    }
  | {
      readonly type: "HunkAccepted";
      readonly hunkId: string;
      readonly viaLgtm: boolean;
      readonly hadBug: boolean;
      readonly bountyDollars: Dollars;
      readonly tokensSpent?: Tokens;
      readonly comboMult?: number;
      readonly comboStep?: number;
      readonly creditGranted?: number;
    }
  | { readonly type: "ReviewStarted"; readonly hunkId: string }
  | {
      readonly type: "ReviewLineChecked";
      readonly hunkId: string;
      readonly reviewedLines: number;
      readonly totalLines: number;
      readonly tokensSpent?: Tokens;
    }
  | {
      readonly type: "BugCaught";
      readonly hunkId: string;
      readonly bugType: BugType;
      readonly source: "review" | "skim" | "queue";
      readonly xpEarned: Xp;
    }
  | { readonly type: "ReviewCompletedClean"; readonly hunkId: string; readonly xpEarned: Xp }
  /** Emitted when a tapped code line yields no spottable bug (clean or needs higher review tier). */
  | { readonly type: "ReviewLineMiss"; readonly hunkId: string; readonly lineIndex: number }
  /** Emitted when the passive Auto-Scan upgrade automatically scans a completed hunk. */
  | {
      readonly type: "ReviewAutoScanned";
      readonly hunkId: string;
      readonly caughtBug: boolean;
      readonly bugKind: BugKind | null;
      readonly xpGained: Xp;
    }
  | {
      readonly type: "CommitLanded";
      readonly hash: string;
      readonly message: string;
      readonly ticketId: TicketId;
    }
  | { readonly type: "PrOpened"; readonly prId: string; readonly ticketId: TicketId }
  | {
      readonly type: "PrAdvanced";
      readonly prId: string;
      readonly from: PipelineStage;
      readonly to: PipelineStage;
    }
  | {
      readonly type: "PrStageEntered";
      readonly prId: string;
      readonly ticketNumber: number;
      readonly stage: PipelineStage | "prod";
    }
  | {
      readonly type: "ProductFeatureShipped";
      readonly featureId: string;
      readonly label: string;
      readonly ticketNumber: number;
    }
  | {
      readonly type: "PrBounced";
      readonly prId: string;
      readonly bugType: BugType | null;
      readonly caughtBy: BugCatcher;
      readonly isFlaky: boolean;
    }
  | {
      readonly type: "TicketShipped";
      readonly ticketId: TicketId;
      readonly prId: string;
      readonly usersGained: Users;
      readonly arrGained: Arr;
      readonly escapedBugCount: number;
    }
  | {
      readonly type: "UpgradePurchased";
      readonly category: UpgradeCategory;
      readonly upgradeId: UpgradeId;
      readonly newLevel: number;
    }
  | { readonly type: "ModelUnlocked"; readonly modelId: ModelId }
  | { readonly type: "ModelSelected"; readonly modelId: ModelId }
  | {
      readonly type: "FeatureToggled";
      readonly feature: ToggleFeatureKey;
      readonly enabled: boolean;
    }
  | {
      readonly type: "EventWarningIssued";
      readonly kind: "incident" | "golden_prompt";
      readonly message: string;
    }
  | {
      readonly type: "IncidentTriggered";
      readonly incidentId: string;
      readonly bugType: BugType;
      readonly severity: BugSeverity;
      readonly errorCode: string;
    }
  | {
      readonly type: "IncidentResolved";
      readonly incidentId: string;
      readonly resolution: IncidentResolution;
      readonly tier: IncidentTier;
      readonly lessonsEarned: Lessons;
      readonly xpEarned: Xp;
    }
  | { readonly type: "GoldenPromptSpawned"; readonly eventId: string }
  | { readonly type: "GoldenPromptMissed"; readonly eventId: string }
  | {
      readonly type: "GoldenPromptActivated";
      readonly eventId: string;
      readonly durationSec: Seconds;
    }
  | { readonly type: "GoldenPromptEnded"; readonly eventId: string }
  | { readonly type: "FlowStateActivated"; readonly durationSec: Seconds }
  | { readonly type: "FlowStateEnded" }
  | {
      readonly type: "SquawkMessagePosted";
      readonly channelId: SquawkChannelId;
      readonly messageId: string;
      readonly reactive?: true;
    }
  | {
      readonly type: "SquawkBannerShown";
      readonly bannerId: string;
      readonly channelId: SquawkChannelId;
    }
  | { readonly type: "SquawkDmAnswered"; readonly decisionId: string; readonly accepted: boolean }
  | {
      readonly type: "ChallengeStarted";
      readonly challengeId: string;
      readonly kind: ChallengeKind;
      readonly title: string;
      readonly durationSec: Seconds;
      readonly target: number;
      readonly rewardDollars: Dollars;
      readonly rewardXp: Xp;
    }
  | {
      readonly type: "ChallengeCompleted";
      readonly challengeId: string;
      readonly kind: ChallengeKind;
      readonly title: string;
      readonly rewardDollars: Dollars;
      readonly rewardXp: Xp;
    }
  | {
      readonly type: "ChallengeFailed";
      readonly challengeId: string;
      readonly kind: ChallengeKind;
      readonly title: string;
    }
  | {
      readonly type: "MilestoneAchieved";
      readonly milestoneId: MilestoneId;
      readonly rewardDollars: Dollars;
    }
  | {
      readonly type: "ActAdvanced";
      readonly from: ActNumber;
      readonly to: ActNumber;
      readonly careerLevel: CareerLevel;
    }
  | { readonly type: "JobHopCompleted"; readonly hopNumber: number; readonly perkId: PerkId }
  | { readonly type: "SettingUpdated"; readonly key: SettingPatch["key"] }
  | { readonly type: "TipDismissed"; readonly tipId: string }
  | { readonly type: "TutorialIntroCompleted" }
  | { readonly type: "TutorialStepDismissed"; readonly stepId: string }
  | { readonly type: "AchievementUnlocked"; readonly achievementId: string }
  | {
      readonly type: "BossStarted";
      readonly bossId: string;
      readonly target: number;
      readonly durationSec: Seconds;
    }
  | {
      readonly type: "BossSecretScrubbed";
      readonly bossId: string;
      readonly lineIndex: number;
      readonly secretLabel: string;
      readonly remainingSecrets: number;
    }
  | {
      readonly type: "BossLineMiss";
      readonly bossId: string;
      readonly lineIndex: number;
      readonly penaltySec: Seconds;
    }
  | {
      readonly type: "BossCompleted";
      readonly bossId: string;
      readonly victory: boolean;
      readonly rewardDollars: Dollars;
      readonly rewardXp: Xp;
      readonly rewardLessons: Lessons;
      readonly collectibleId: string | null;
    }
  | { readonly type: "EndingReached"; readonly endingId: GameEndingId }
  | { readonly type: "LayoffsTriggered" }
  | {
      readonly type: "LayoffBlitzStarted";
      readonly durationSec: Seconds;
      readonly cashMultiplier: number;
    }
  | { readonly type: "JobHopOffered"; readonly fromAct: ActNumber; readonly toAct: ActNumber }
  | {
      readonly type: "ComboChanged";
      readonly comboCount: number;
      readonly multiplier: number;
      readonly broken: boolean;
    }
  | {
      readonly type: "HunkCritted";
      readonly hunkId: string;
      readonly bonusDollars: Dollars;
      readonly creditGranted: number;
      readonly comboCount: number;
      readonly primed?: boolean;
    }
  | {
      readonly type: "OneShotLanded";
      readonly hunkId: string;
      readonly creditGranted: number;
      readonly bonusDollars: Dollars;
      readonly caption?: string;
    }
  | {
      readonly type: "ShipJackpot";
      readonly ticketId: TicketId;
      readonly multiplier: number;
      readonly bonusDollars: Dollars;
      readonly prId?: string;
    }
  | {
      readonly type: "MergeConflictTriggered";
      readonly laneA: number;
      readonly laneB: number;
      readonly resolved: boolean;
    };

/** Discriminated union of all domain events emitted by core.step(). */
export type DomainEvent = CoreDomainEvent | V6DomainEvent | V9DomainEvent;
