import type { ModelTierRole } from "../content/schemas";
import type { BugType } from "../domain-types";
import type {
  EscalationItem,
  PlaybookRoutingMap,
  PostmortemDraftState,
  QuarterlyOkrState,
  RoleSeatState,
  SquadConfigState,
  TeachOfferState,
} from "../state-v9";
import type { Ratio } from "../units";

/** Read-only view of Act 1 V9 automation controls (Prompt Latch, Batch Skim, Pair Agent Lite). */
export interface Act1AutomationView {
  readonly promptLatchUnlocked: boolean;
  readonly promptLatchActive: boolean;
  readonly batchSkimUnlocked: boolean;
  readonly pendingBoilerplateCount: number;
  readonly canBatchSkim: boolean;
  readonly skimAccuracyPct: number;
  readonly pairAgentLiteChancePct: number;
  readonly collapsedBoilerplateReview: boolean;
}

/** Read-only view of Teach-the-Bot progress, active Priya offer, and Priya trust. */
export interface TeachTheBotView {
  readonly pendingOffer: TeachOfferState | null;
  readonly queuedCount: number;
  readonly unlockedRuleIds: readonly string[];
  readonly unlockedBugTypes: readonly BugType[];
  readonly autoFixedCount: number;
  readonly priyaCaughtCount: number;
  readonly priyaTrust: number;
  readonly priyaSkipsBoilerplate: boolean;
  readonly catchesByBugType: Readonly<Partial<Record<BugType, number>>>;
}

/** Read-only view of Era 2 Foreman / Era 3 Multi-Agent Org seats, budget split, routing & escalations. */
export interface AgentOrgView {
  readonly unlocked: boolean;
  readonly isEra3OrgMap: boolean;
  readonly seats: readonly RoleSeatState[];
  readonly ownedTiers: readonly ModelTierRole[];
  readonly activeSeatCount: number;
  readonly perSeatTokenShare: Ratio;
  readonly routingUnlocked: boolean;
  readonly routing: PlaybookRoutingMap;
  readonly escalations: readonly EscalationItem[];
  readonly escalationsResolved: number;
  readonly fixerIncidentsHandled: number;
  readonly fineTuneLevel: number;
  readonly reviewerCatchRatesPct: Readonly<Record<ModelTierRole, number>>;
}

/** Read-only view of Endless Org systems (Quarterly OKR, Postmortem draft, Multi-Squads). */
export interface EndlessOrgView {
  readonly active: boolean;
  readonly okr: QuarterlyOkrState | null;
  readonly postmortemDraft: PostmortemDraftState | null;
  readonly pickedPostmortemPerks: readonly string[];
  readonly activeSquadIndex: number;
  readonly squads: readonly SquadConfigState[];
  readonly multiSquadUnlocked: boolean;
}
