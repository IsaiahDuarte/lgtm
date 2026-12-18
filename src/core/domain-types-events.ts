import type { Dollars, Seconds, Xp } from "./units";
import type {
  ActNumber,
  BossMinigameKind,
  BugSeverity,
  BugType,
  GameEndingId,
  MergeConflictSide,
  PerkId,
  TicketId,
} from "./domain-types";

/** Severity/role classification for structured mobile-legible incident triage logs. */
export type IncidentLogKind = "error" | "warn" | "info" | "stack";

/** Scrollable log row inside the incident triage minigame. */
export interface IncidentLogLine {
  readonly index: number;
  readonly text: string;
  readonly kind?: IncidentLogKind;
  readonly summary?: string;
  readonly isRootCause: boolean;
  readonly tapped: boolean;
}

/** Active production incident minigame state. */
export interface IncidentState {
  readonly kind: "incident";
  readonly id: string;
  readonly bugId: string;
  readonly ticketId: TicketId;
  readonly bugType: BugType;
  readonly severity: BugSeverity;
  readonly errorCode: string;
  readonly startedAtSec: Seconds;
  readonly elapsedSec: Seconds;
  readonly logLines: readonly IncidentLogLine[];
  readonly matchedCount: number;
  readonly requiredMatches: number;
  readonly phase: "triage" | "choose_resolution";
}

/** Active Golden Prompt drifting sticky-note / burst state. */
export interface GoldenPromptState {
  readonly kind: "golden_prompt";
  readonly id: string;
  readonly phase: "drifting" | "active";
  readonly remainingSec: Seconds;
  readonly durationSec: Seconds;
  readonly speedMultiplier: number;
}

/** At most one chaotic event or burst minigame is active at a time. */
export type ActiveEvent = IncidentState | GoldenPromptState | null;

/** Heads-up banner shown for 3 s before a chaotic event triggers. */
export interface PendingEventWarning {
  readonly kind: "incident" | "golden_prompt";
  readonly message: string;
  readonly remainingSec: Seconds;
  readonly incidentBugId?: string;
  readonly incidentScripted?: boolean;
}

/** Pending job-hop prestige offer presenting a pick-1-of-N perk choice. */
export interface JobHopOfferState {
  readonly fromAct: ActNumber;
  readonly toAct: ActNumber;
  readonly perkChoices: readonly PerkId[];
  readonly offeredAtSec: Seconds;
}

/** Single code/config line rendered during The Audit secret-spotting boss takeover. */
export interface BossSecretLine {
  readonly index: number;
  readonly code: string;
  readonly isSecret: boolean;
  readonly scrubbed: boolean;
  readonly secretLabel?: string;
}

/** Active Act boss climax encounter tracked separately from normal random events. */
export interface ActiveBossState {
  readonly bossId: string;
  readonly act: ActNumber;
  readonly minigameKind: BossMinigameKind;
  readonly startedAtSec: Seconds;
  readonly remainingSec: Seconds;
  readonly durationSec: Seconds;
  readonly stage: number;
  readonly totalStages: number;
  readonly progress: number;
  readonly target: number;
  readonly awaitFinaleChoice: boolean;
  readonly secretLines?: readonly BossSecretLine[];
}

/** Finale ending state unlocked after clearing The PR (10,482 files changed). */
export interface EndingState {
  readonly chosenEndingId: GameEndingId;
  readonly unlockedEndingIds: readonly GameEndingId[];
  readonly endlessUnlocked: boolean;
  readonly endlessActive: boolean;
  readonly reachedAtSec: Seconds;
}

/** Active interactive Swarm ours/theirs merge conflict minigame state. */
export interface MergeConflictState {
  readonly id: string;
  readonly laneA: number;
  readonly laneB: number;
  readonly filePath: string;
  readonly oursSnippet: string;
  readonly theirsSnippet: string;
  readonly correctSide: MergeConflictSide;
  readonly hint?: string;
  readonly contextBefore?: readonly string[];
  readonly contextAfter?: readonly string[];
  readonly createdAtSec: Seconds;
  readonly remainingSec: Seconds;
  readonly durationSec: Seconds;
}

/** Category of timed mini-challenge launched by accepting a coworker DM decision. */
export type ChallengeKind =
  "eod_demo" | "review_sprint" | "skip_tests" | "clean_ship" | "prompt_sprint";

/** Active timed mini-challenge started by accepting a coworker Squawk DM decision. */
export interface ActiveChallengeState {
  readonly id: string;
  readonly kind: ChallengeKind;
  readonly title: string;
  readonly description: string;
  readonly remainingSec: Seconds;
  readonly durationSec: Seconds;
  readonly progress: number;
  readonly target: number;
  readonly rewardDollars: Dollars;
  readonly rewardXp: Xp;
}
