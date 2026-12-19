import type { ModelTierRole, TicketRiskClass } from "./content/schemas";
import { DEFAULT_PLAYBOOK_BY_RISK } from "./content/v9/playbooks";
import type { AgentRoleId, PlaybookId } from "./content/v9/index";
import { PRIYA_CAUGHT_YOUR_BUG_COPY } from "./content/v9/teach-rules";
import type {
  BugType,
  HunkHandoffMeta,
  HunkHandoffState,
  HunkRiskTag,
  TicketId,
} from "./domain-types";
import type { Seconds } from "./units";
import { seconds } from "./units";

export type {
  AgentRoleId,
  HunkHandoffMeta,
  HunkHandoffState,
  HunkRiskTag,
  PlaybookId,
  TicketRiskClass,
};

/** Player decision when resolving a queued Escalation item. */
export type EscalationDecision = "approve" | "block" | "send_back";

/** Reason an escalation item was placed into the Escalation Queue. */
export type EscalationReason =
  | "reviewer_disagreement"
  | "low_confidence"
  | "merge_conflict"
  | "gatekeeper_risky"
  | "critical_incident";

/** Pending Priya DM Teach-the-Bot lint rule unlock offer. */
export interface TeachOfferState {
  readonly ruleId: string;
  readonly bugType: BugType;
  readonly offeredAtSec: Seconds;
}

/** Teach-the-Bot catch history, unlocked lint rules, and Priya trust state. */
export interface TeachState {
  readonly catchesByBugType: Readonly<Partial<Record<BugType, number>>>;
  readonly pendingOffer: TeachOfferState | null;
  readonly queuedOffers: readonly BugType[];
  readonly unlockedRuleIds: readonly string[];
  readonly unlockedBugTypes: readonly BugType[];
  readonly autoFixedCount: number;
  readonly priyaCaughtCount: number;
  readonly priyaTrust: number;
  readonly priyaSkipsBoilerplate: boolean;
}

/** Single configurable seat in Era 2 Foreman (2 seats) or Era 3 Org Map (up to 8 seats). */
export interface RoleSeatState {
  readonly seatId: string;
  readonly role: AgentRoleId;
  readonly tier: ModelTierRole | null;
  readonly enabled: boolean;
}

/** Playbook routing table mapping each ticket risk class to a PlaybookId. */
export type PlaybookRoutingMap = Readonly<Record<TicketRiskClass, PlaybookId>>;

/** Actionable escalation awaiting player judgment (Approve / Block / Send Back). */
export interface EscalationItem {
  readonly id: string;
  readonly reason: EscalationReason;
  readonly ticketId: TicketId;
  readonly hunkId: string | null;
  readonly filePath: string;
  readonly agentTier: ModelTierRole;
  readonly confidencePct: number;
  readonly suspectedBugType: BugType | null;
  readonly summary: string;
  readonly createdAtSec: Seconds;
  readonly playbook: PlaybookId;
}

/** Per-squad Org configuration for Endless Multi-Squad management. */
export interface SquadConfigState {
  readonly id: string;
  readonly name: string;
  readonly seats: readonly RoleSeatState[];
  readonly routing: PlaybookRoutingMap;
}

/** Era 2 Foreman & Era 3 Multi-Agent Org runtime state. */
export interface OrgState {
  readonly seats: readonly RoleSeatState[];
  readonly routing: PlaybookRoutingMap;
  readonly escalations: readonly EscalationItem[];
  readonly fineTuneLevel: number;
  readonly escalationsResolved: number;
  readonly fixerIncidentsHandled: number;
  readonly lastEscalationAtSec: Seconds | null;
}

/** Active Quarterly OKR mutator & target tracked during Endless mode. */
export interface QuarterlyOkrState {
  readonly quarterIndex: number;
  readonly okrId: string;
  readonly title: string;
  readonly mutatorId: string;
  readonly remainingSec: Seconds;
  readonly durationSec: Seconds;
  readonly progress: number;
  readonly target: number;
  readonly streak: number;
  readonly completedQuarters: number;
  readonly failedIncidentsInQuarter: number;
}

/** Active 1-of-3 Postmortem perk draft offered after an Endless incident resolves. */
export interface PostmortemDraftState {
  readonly id: string;
  readonly incidentId: string;
  readonly options: readonly string[];
  readonly createdAtSec: Seconds;
}

/** Endless Org progression: Quarterly OKRs, Postmortem drafts, Multi-Squads, Endless bosses. */
export interface EndlessOrgState {
  readonly okr: QuarterlyOkrState | null;
  readonly postmortemDraft: PostmortemDraftState | null;
  readonly pickedPostmortemPerks: readonly string[];
  readonly activeSquadIndex: number;
  readonly squads: readonly SquadConfigState[];
  readonly endlessBossIndex: number;
  readonly nextEndlessBossAtShipCount: number;
}

/** Root V9 state slice persisted under `state.v9` (SAVE_VERSION 4). */
export interface V9State {
  readonly promptLatchActive: boolean;
  readonly collapsedBoilerplateReview: boolean;
  readonly teach: TeachState;
  readonly org: OrgState;
  readonly endless: EndlessOrgState;
}

/** Default playbook routing table sourced directly from V9 content definitions. */
export const DEFAULT_PLAYBOOK_ROUTING: PlaybookRoutingMap = DEFAULT_PLAYBOOK_BY_RISK;

/** Default Era 2 Foreman 2-seat configuration (Coder + Reviewer). */
export function createDefaultEra2Seats(
  coderTier: ModelTierRole | null = null,
  reviewerTier: ModelTierRole | null = null,
): readonly RoleSeatState[] {
  return [
    { seatId: "seat-coder-1", role: "coder", tier: coderTier, enabled: true },
    { seatId: "seat-reviewer-1", role: "reviewer", tier: reviewerTier, enabled: true },
  ];
}

/** Default Era 3 Org Map 8-seat layout (5 active baseline + 3 expandable seats). */
export function createDefaultEra3Seats(
  coderTier: ModelTierRole | null = "workhorse",
  reviewerTier: ModelTierRole | null = "fast",
): readonly RoleSeatState[] {
  return [
    { seatId: "seat-coder-1", role: "coder", tier: coderTier, enabled: true },
    { seatId: "seat-reviewer-1", role: "reviewer", tier: reviewerTier, enabled: true },
    { seatId: "seat-fixer-1", role: "fixer", tier: reviewerTier, enabled: true },
    { seatId: "seat-planner-1", role: "planner", tier: null, enabled: true },
    { seatId: "seat-release-1", role: "release", tier: null, enabled: true },
    { seatId: "seat-coder-2", role: "coder", tier: null, enabled: false },
    { seatId: "seat-reviewer-2", role: "reviewer", tier: null, enabled: false },
    { seatId: "seat-fixer-2", role: "fixer", tier: null, enabled: false },
  ];
}

/** Default initial Teach-the-Bot & Priya trust state. */
export function createInitialTeachState(): TeachState {
  return {
    catchesByBugType: {},
    pendingOffer: null,
    queuedOffers: [],
    unlockedRuleIds: [],
    unlockedBugTypes: [],
    autoFixedCount: 0,
    priyaCaughtCount: 0,
    priyaTrust: PRIYA_CAUGHT_YOUR_BUG_COPY.initialTrust,
    priyaSkipsBoilerplate: false,
  };
}

/** Default initial Squads list (Squad Alpha active by default). */
export function createInitialSquads(
  seats: readonly RoleSeatState[],
  routing: PlaybookRoutingMap,
): readonly SquadConfigState[] {
  return [{ id: "squad-alpha", name: "Squad Alpha", seats, routing }];
}

/** Creates the deterministic initial V9State for a new Act 1 save or v3->v4 migration. */
export function createInitialV9State(): V9State {
  const initialSeats = createDefaultEra2Seats(null, null);
  return {
    promptLatchActive: false,
    collapsedBoilerplateReview: true,
    teach: createInitialTeachState(),
    org: {
      seats: initialSeats,
      routing: DEFAULT_PLAYBOOK_ROUTING,
      escalations: [],
      fineTuneLevel: 0,
      escalationsResolved: 0,
      fixerIncidentsHandled: 0,
      lastEscalationAtSec: null,
    },
    endless: {
      okr: null,
      postmortemDraft: null,
      pickedPostmortemPerks: [],
      activeSquadIndex: 0,
      squads: createInitialSquads(initialSeats, DEFAULT_PLAYBOOK_ROUTING),
      endlessBossIndex: 0,
      nextEndlessBossAtShipCount: 12,
    },
  };
}

/** Carries permanent V9 knowledge across Job Hop while initializing Act 3 Org Map seats. */
export function resetV9ForJobHop(prev: V9State, targetAct: 1 | 2 | 3): V9State {
  const seats =
    targetAct === 3
      ? createDefaultEra3Seats("workhorse", "fast")
      : createDefaultEra2Seats("fast", "starter");
  return {
    promptLatchActive: false,
    collapsedBoilerplateReview: prev.collapsedBoilerplateReview,
    teach: {
      ...prev.teach,
      pendingOffer: null,
      queuedOffers: [],
    },
    org: {
      ...prev.org,
      seats,
      escalations: [],
      lastEscalationAtSec: null,
    },
    endless: {
      ...prev.endless,
      postmortemDraft: null,
      squads: createInitialSquads(seats, prev.org.routing),
      activeSquadIndex: 0,
    },
  };
}

/** Constant zero-seconds helper exported for V9 state consumers. */
export const ZERO_V9_SEC: Seconds = seconds(0);
