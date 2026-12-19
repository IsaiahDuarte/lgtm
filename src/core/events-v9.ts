import type { ModelTierRole } from "./content/schemas";
import type { BugType, TicketId } from "./domain-types";
import type {
  AgentRoleId,
  EscalationDecision,
  EscalationReason,
  HunkHandoffState,
  PlaybookId,
  TicketRiskClass,
} from "./state-v9";
import type { Dollars, Xp } from "./units";

/** Discriminated union of all V9 domain events appended to `DomainEvent`. */
export type V9DomainEvent =
  | { readonly type: "PromptLatchToggled"; readonly active: boolean }
  | {
      readonly type: "BatchSkimCompleted";
      readonly skimmedCount: number;
      readonly bugsCaught: number;
      readonly bugsMissed: number;
      readonly xpEarned: Xp;
    }
  | {
      readonly type: "PairAgentLiteEvaluated";
      readonly hunkId: string;
      readonly hadBug: boolean;
      readonly caughtBug: boolean;
    }
  | {
      readonly type: "TeachOfferQueued";
      readonly ruleId: string;
      readonly bugType: BugType;
    }
  | {
      readonly type: "TeachRuleUnlocked";
      readonly ruleId: string;
      readonly bugType: BugType;
    }
  | {
      readonly type: "LintAutoFixedHunk";
      readonly hunkId: string;
      readonly ruleId: string;
      readonly bugType: BugType;
      readonly xpEarned: Xp;
    }
  | {
      readonly type: "PriyaTrustChanged";
      readonly priyaTrust: number;
      readonly priyaCaughtCount: number;
      readonly skipsBoilerplate: boolean;
    }
  | {
      readonly type: "RoleSeatAssigned";
      readonly seatId: string;
      readonly role: AgentRoleId;
      readonly tier: ModelTierRole | null;
    }
  | {
      readonly type: "HunkHandedOff";
      readonly hunkId: string;
      readonly reviewedByTier: ModelTierRole;
      readonly handoffState: HunkHandoffState;
      readonly confidencePct: number;
    }
  | {
      readonly type: "PlaybookRoutingUpdated";
      readonly riskClass: TicketRiskClass;
      readonly playbook: PlaybookId;
    }
  | {
      readonly type: "EscalationQueued";
      readonly escalationId: string;
      readonly reason: EscalationReason;
      readonly ticketId: TicketId;
      readonly agentTier: ModelTierRole;
      readonly confidencePct: number;
    }
  | {
      readonly type: "EscalationResolved";
      readonly escalationId: string;
      readonly decision: EscalationDecision;
      readonly bugCaught: boolean;
      readonly xpEarned: Xp;
    }
  | {
      readonly type: "FixerHandledIncident";
      readonly incidentId: string;
      readonly fixerTier: ModelTierRole;
      readonly injectedBug: boolean;
    }
  | {
      readonly type: "QuarterlyOkrStarted";
      readonly quarterIndex: number;
      readonly okrId: string;
      readonly mutatorId: string;
      readonly target: number;
    }
  | {
      readonly type: "QuarterlyOkrCompleted";
      readonly quarterIndex: number;
      readonly okrId: string;
      readonly succeeded: boolean;
      readonly streak: number;
      readonly rewardDollars: Dollars;
      readonly rewardXp: Xp;
    }
  | {
      readonly type: "PostmortemDraftOffered";
      readonly draftId: string;
      readonly options: readonly string[];
    }
  | {
      readonly type: "PostmortemPerkPicked";
      readonly perkId: string;
    }
  | {
      readonly type: "SquadSwitched";
      readonly activeSquadIndex: number;
      readonly squadId: string;
    };
