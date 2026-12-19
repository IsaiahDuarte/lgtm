import { CORE_TUNING, EVENTS_TUNING } from "./content/events";
import type {
  ActiveBossState,
  ActiveChallengeState,
  ActiveEvent,
  ActivePrBlock,
  ActNumber,
  CareerLevel,
  EditorHunk,
  EndingState,
  GitCommit,
  HunkBug,
  JobHopOfferState,
  LatentBug,
  MergeConflictState,
  ModelId,
  PendingEventWarning,
  PerkId,
  PullRequest,
  QueuedReviewItem,
  RolledBackTicket,
  TicketId,
  UpgradeId,
} from "./domain-types";
import { getAct1StoryTickets, getFirstAct1StoryTicket } from "./progression/tickets";
import { createRngState } from "./rng";
import type { RngState } from "./rng";
import { createInitialSquawkState } from "./squawk-types";
import type { SquawkState } from "./squawk-types";
import {
  createInitialEditorState,
  createInitialStats,
  createInitialTutorialState,
  createInitialUpgradesState,
  createInitialV1Extras,
} from "./state-stats";
import type { StatsState } from "./state-stats";
import { createInitialV6State } from "./state-v6";
import { createInitialV9State } from "./state-v9";
import type { V6State } from "./state-v6";
import type { V9State } from "./state-v9";
import { arr, dollars, hunkCount, lessons, ratio, seconds, users, xp } from "./units";
import type { Arr, Dollars, HunkCount, Lessons, Ratio, Seconds, Tokens, Users, Xp } from "./units";

export type { StatsState } from "./state-stats";
export { createInitialV6State } from "./state-v6";
export { createInitialV9State } from "./state-v9";
export type * from "./state-v6";
export type * from "./state-v9";

/** Monotonic schema version incremented on every breaking GameState change. */
export const SAVE_VERSION = 4;

/** In-game day length in seconds (~6 minutes per spec-v1.md §6a). */
export const DAY_DURATION_SEC = seconds(360);

const INITIAL_ENTITY_SEQ = 1;
const INITIAL_MODEL_ID: ModelId = "tab-complete";

export interface ClockState {
  readonly elapsedSec: Seconds;
  readonly dayTimeSec: Seconds;
  readonly act: ActNumber;
  readonly careerLevel: CareerLevel;
  readonly tickCount: number;
}

export interface CurrenciesState {
  readonly dollars: Dollars;
  readonly tokens: Tokens;
  readonly tokenCap: Tokens;
  readonly tokenRefillPerSec: Tokens;
  readonly xp: Xp;
  readonly lessons: Lessons;
}

export interface ProductState {
  readonly users: Users;
  readonly arr: Arr;
  readonly dollarsPerSec: Dollars;
}

export interface PrestigeState {
  readonly lifetimeArr: Arr;
  readonly hops: number;
  readonly perks: readonly PerkId[];
}

export interface ModelState {
  readonly activeModelId: ModelId;
  readonly availableModelIds: readonly ModelId[];
  readonly unlockedModelIds: readonly ModelId[];
  readonly dryCueShown: boolean;
}

export interface SprintState {
  readonly activeTicketId: TicketId | null;
  readonly ticketsCompleted: number;
  readonly hunksCommittedInTicket: HunkCount;
  readonly hunksRequiredForTicket: HunkCount;
  readonly backlogOrder: readonly TicketId[];
  readonly backlogIndex: number;
  readonly shippedTicketIds: readonly TicketId[];
}

export interface EditorState {
  readonly hunks: readonly EditorHunk[];
  readonly hunksAcceptedSinceLastCommit: HunkCount;
  readonly commitsSinceLastPr: number;
  readonly pendingPrBugs: readonly HunkBug[];
  readonly pendingPrCommitHashes: readonly string[];
  readonly pendingPrBlocks: readonly ActivePrBlock[];
  readonly comboCount: number;
}

export interface PipelineState {
  readonly pullRequests: readonly PullRequest[];
  readonly gitHistory: readonly GitCommit[];
}

export interface ProdState {
  readonly latentBugs: readonly LatentBug[];
  readonly rolledBack: readonly RolledBackTicket[];
  readonly coverageDebt: Ratio;
}

export interface EventsState {
  readonly activeEvent: ActiveEvent;
  readonly pendingWarning: PendingEventWarning | null;
  readonly activeChallenge: ActiveChallengeState | null;
  readonly nextGoldenPromptAtSec: Seconds;
  readonly lastIncidentAtSec: Seconds | null;
  readonly layoffBlitzRemainingSec: Seconds;
}

export interface FlowState {
  readonly meter: Ratio;
  readonly activeRemainingSec: Seconds;
  readonly durationSec: Seconds;
}

export interface UpgradeTogglesState {
  readonly yoloMode: boolean;
  readonly fridayDeploys: boolean;
}

export interface UpgradesState {
  readonly tools: Readonly<Partial<Record<UpgradeId, number>>>;
  readonly skills: Readonly<Partial<Record<UpgradeId, number>>>;
  readonly practices: Readonly<Partial<Record<UpgradeId, number>>>;
  readonly toggles: UpgradeTogglesState;
}

export interface StoryState {
  readonly firedBeatIds: readonly string[];
  readonly layoffsOccurred: boolean;
  readonly layoffBlitzTicketsShipped: number;
}

export interface TutorialState {
  readonly dismissedTips: readonly string[];
  readonly ghostSwipeShown: boolean;
  readonly firstIncidentScripted: boolean;
  readonly introCompleted: boolean;
  readonly dismissedStepIds: readonly string[];
}

/** Gameplay-affecting settings stored in GameState (device/presentation prefs live in platform/storage.ts). */
export interface SettingsState {
  readonly easyMode: boolean;
}

/** Root plain JSON-serializable state of an LGTM simulation session. */
export interface GameState {
  readonly rng: RngState;
  readonly nextEntitySeq: number;
  readonly clock: ClockState;
  readonly currencies: CurrenciesState;
  readonly product: ProductState;
  readonly prestige: PrestigeState;
  readonly model: ModelState;
  readonly sprint: SprintState;
  readonly editor: EditorState;
  readonly reviewQueue: readonly QueuedReviewItem[];
  readonly pipeline: PipelineState;
  readonly prod: ProdState;
  readonly events: EventsState;
  readonly flow: FlowState;
  readonly upgrades: UpgradesState;
  readonly squawk: SquawkState;
  readonly story: StoryState;
  readonly jobHopOffer: JobHopOfferState | null;
  readonly tutorial: TutorialState;
  readonly settings: SettingsState;
  readonly stats: StatsState;
  readonly achievements: readonly string[];
  readonly boss: ActiveBossState | null;
  readonly bossRetryCooldownSec: Seconds;
  readonly defeatedBossIds: readonly string[];
  readonly ending: EndingState | null;
  readonly mergeConflict: MergeConflictState | null;
  readonly agentAutoPromptCooldownSec: Seconds;
  readonly swarmLaneCount: number;
  readonly thinkingBubbleText: string | null;
  readonly v6: V6State;
  readonly v9: V9State;
}

function createInitialClock(): ClockState {
  return {
    elapsedSec: seconds(0),
    dayTimeSec: seconds(0),
    act: 1,
    careerLevel: "junior",
    tickCount: 0,
  };
}

function createInitialCurrencies(): CurrenciesState {
  return {
    dollars: dollars(0),
    tokens: CORE_TUNING.tokens.initialCap,
    tokenCap: CORE_TUNING.tokens.initialCap,
    tokenRefillPerSec: CORE_TUNING.tokens.initialRefillPerSec,
    xp: xp(0),
    lessons: lessons(0),
  };
}

function createInitialSprint(): SprintState {
  const storyTickets = getAct1StoryTickets();
  const firstTicket = getFirstAct1StoryTicket();
  return {
    activeTicketId: firstTicket.id,
    ticketsCompleted: 0,
    hunksCommittedInTicket: hunkCount(0),
    hunksRequiredForTicket: firstTicket.hunksRequired,
    backlogOrder: storyTickets.map((ticket) => ticket.id),
    backlogIndex: 0,
    shippedTicketIds: [],
  };
}

function createInitialEvents(): EventsState {
  const midpointSec = seconds(
    (EVENTS_TUNING.goldenPrompt.minIntervalSec + EVENTS_TUNING.goldenPrompt.maxIntervalSec) / 2,
  );
  return {
    activeEvent: null,
    pendingWarning: null,
    activeChallenge: null,
    nextGoldenPromptAtSec: midpointSec,
    lastIncidentAtSec: null,
    layoffBlitzRemainingSec: seconds(0),
  };
}

/** Creates a deterministic initial Act 1 GameState for a given numeric seed. */
export function createInitialState(seed: number): GameState {
  return {
    rng: createRngState(seed),
    nextEntitySeq: INITIAL_ENTITY_SEQ,
    clock: createInitialClock(),
    currencies: createInitialCurrencies(),
    product: { users: users(0), arr: arr(0), dollarsPerSec: dollars(0) },
    prestige: { lifetimeArr: arr(0), hops: 0, perks: [] },
    model: {
      activeModelId: INITIAL_MODEL_ID,
      availableModelIds: [INITIAL_MODEL_ID],
      unlockedModelIds: [INITIAL_MODEL_ID],
      dryCueShown: false,
    },
    sprint: createInitialSprint(),
    editor: createInitialEditorState(),
    reviewQueue: [],
    pipeline: { pullRequests: [], gitHistory: [] },
    prod: { latentBugs: [], rolledBack: [], coverageDebt: ratio(0) },
    events: createInitialEvents(),
    flow: { meter: ratio(0), activeRemainingSec: seconds(0), durationSec: seconds(0) },
    upgrades: createInitialUpgradesState(),
    squawk: createInitialSquawkState(),
    story: { firedBeatIds: [], layoffsOccurred: false, layoffBlitzTicketsShipped: 0 },
    jobHopOffer: null,
    tutorial: createInitialTutorialState(),
    settings: { easyMode: false },
    stats: createInitialStats(),
    ...createInitialV1Extras(),
    v6: createInitialV6State(),
    v9: createInitialV9State(),
  };
}
