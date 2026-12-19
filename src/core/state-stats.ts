import type {
  ActiveBossState,
  EndingState,
  GameEndingId,
  IncidentTier,
  MergeConflictState,
  MilestoneId,
} from "./domain-types";
import { dollars, hunkCount, seconds, xp } from "./units";
import type { Dollars, Seconds, Xp } from "./units";

const INITIAL_SWARM_LANES = 1;

/** Full V1 root state extension fields (bosses, achievements, endings, Swarm/Quill 3 runtime). */
export interface V1ExtrasState {
  readonly achievements: readonly string[];
  readonly boss: ActiveBossState | null;
  readonly bossRetryCooldownSec: Seconds;
  readonly defeatedBossIds: readonly string[];
  readonly ending: EndingState | null;
  readonly mergeConflict: MergeConflictState | null;
  readonly agentAutoPromptCooldownSec: Seconds;
  readonly swarmLaneCount: number;
  readonly thinkingBubbleText: string | null;
}

/** Creates initial Full V1 root extension fields for a fresh session. */
export function createInitialV1Extras(): V1ExtrasState {
  return {
    achievements: [],
    boss: null,
    bossRetryCooldownSec: seconds(0),
    defeatedBossIds: [],
    ending: null,
    mergeConflict: null,
    agentAutoPromptCooldownSec: seconds(0),
    swarmLaneCount: INITIAL_SWARM_LANES,
    thinkingBubbleText: null,
  };
}

/** Creates initial tutorial flags for a fresh session. */
export function createInitialTutorialState(): {
  readonly dismissedTips: readonly string[];
  readonly ghostSwipeShown: boolean;
  readonly firstIncidentScripted: boolean;
  readonly introCompleted: boolean;
  readonly dismissedStepIds: readonly string[];
} {
  return {
    dismissedTips: [],
    ghostSwipeShown: false,
    firstIncidentScripted: false,
    introCompleted: false,
    dismissedStepIds: [],
  };
}

/** Creates initial empty upgrades map and disabled toggles. */
export function createInitialUpgradesState(): {
  readonly tools: Readonly<Partial<Record<string, number>>>;
  readonly skills: Readonly<Partial<Record<string, number>>>;
  readonly practices: Readonly<Partial<Record<string, number>>>;
  readonly toggles: { readonly yoloMode: boolean; readonly fridayDeploys: boolean };
} {
  return {
    tools: {},
    skills: {},
    practices: {},
    toggles: { yoloMode: false, fridayDeploys: false },
  };
}

/** Cumulative and streak simulation statistics tracked for perf reviews, sim metrics, and achievements. */
export interface StatsState {
  readonly hunksAccepted: number;
  readonly hunksReviewed: number;
  readonly hunksLgtmed: number;
  readonly bugsCaughtByReview: number;
  readonly bugsCaughtByCi: number;
  readonly bugsShipped: number;
  readonly incidentsSurvived: number;
  readonly commitsLanded: number;
  readonly prsMerged: number;
  readonly ticketsShipped: number;
  readonly careerTicketsShipped: number;
  readonly goldenPromptsTapped: number;
  readonly flowStatesTriggered: number;
  readonly deadTimeSec: Seconds;
  readonly activeTimeSec: Seconds;
  readonly achievedMilestones: readonly MilestoneId[];
  readonly lgtmStreak: number;
  readonly maxLgtmStreak: number;
  readonly eagleEyeStreak: number;
  readonly maxEagleEyeStreak: number;
  readonly cleanShipStreak: number;
  readonly maxCleanShipStreak: number;
  readonly buggyPrsShippedUnreviewed: number;
  readonly achievedIncidentTiers: readonly IncidentTier[];
  readonly fridayDeploysShipped: number;
  readonly yoloHunksAccepted: number;
  readonly rmRfSurvived: number;
  readonly leakedKeysRotated: number;
  readonly mergeConflictsResolved: number;
  readonly offlineCatchupsClaimed: number;
  readonly catWalkedKeyboard: number;
  readonly sustainedHunksPerSec: number;
  readonly thePrOpened: boolean;
  readonly act1ClearSec: Seconds | null;
  readonly act2ClearSec: Seconds | null;
  readonly v1ClearSec: Seconds | null;
  readonly v1Incidents: number | null;
  readonly v1BugsShipped: number | null;
  readonly v1EndingId: GameEndingId | null;
  readonly peakDollarsPerSec: Dollars;
  readonly bestMttrSec: Seconds | null;
  readonly debugUsed: boolean;
  readonly lifetimeXp: Xp;
  readonly bestCombo: number;
}

function createInitialCareerStats(): Pick<
  StatsState,
  | "act1ClearSec"
  | "act2ClearSec"
  | "v1ClearSec"
  | "v1Incidents"
  | "v1BugsShipped"
  | "v1EndingId"
  | "peakDollarsPerSec"
  | "bestMttrSec"
  | "debugUsed"
  | "lifetimeXp"
  | "bestCombo"
> {
  return {
    act1ClearSec: null,
    act2ClearSec: null,
    v1ClearSec: null,
    v1Incidents: null,
    v1BugsShipped: null,
    v1EndingId: null,
    peakDollarsPerSec: dollars(0),
    bestMttrSec: null,
    debugUsed: false,
    lifetimeXp: xp(0),
    bestCombo: 0,
  };
}

/** Creates an empty initial EditorState for a new run. */
export function createInitialEditorState() {
  return {
    hunks: [],
    hunksAcceptedSinceLastCommit: hunkCount(0),
    commitsSinceLastPr: 0,
    pendingPrBugs: [],
    pendingPrCommitHashes: [],
    pendingPrBlocks: [],
    comboCount: 0,
  };
}

/** Creates zeroed initial StatsState for a new run (also supplies forward-compatible save defaults). */
export function createInitialStats(): StatsState {
  return {
    hunksAccepted: 0,
    hunksReviewed: 0,
    hunksLgtmed: 0,
    bugsCaughtByReview: 0,
    bugsCaughtByCi: 0,
    bugsShipped: 0,
    incidentsSurvived: 0,
    commitsLanded: 0,
    prsMerged: 0,
    ticketsShipped: 0,
    careerTicketsShipped: 0,
    goldenPromptsTapped: 0,
    flowStatesTriggered: 0,
    deadTimeSec: seconds(0),
    activeTimeSec: seconds(0),
    achievedMilestones: [],
    lgtmStreak: 0,
    maxLgtmStreak: 0,
    eagleEyeStreak: 0,
    maxEagleEyeStreak: 0,
    cleanShipStreak: 0,
    maxCleanShipStreak: 0,
    buggyPrsShippedUnreviewed: 0,
    achievedIncidentTiers: [],
    fridayDeploysShipped: 0,
    yoloHunksAccepted: 0,
    rmRfSurvived: 0,
    leakedKeysRotated: 0,
    mergeConflictsResolved: 0,
    offlineCatchupsClaimed: 0,
    catWalkedKeyboard: 0,
    sustainedHunksPerSec: 0,
    thePrOpened: false,
    ...createInitialCareerStats(),
  };
}
