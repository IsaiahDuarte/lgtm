import type { Dollars, Ratio, Seconds, Xp } from "./units";

/** Semantic ID aliases — tightened to derived literal unions when content lands in Phase 1. */
export type TicketId = string;
export type ModelId = string;
export type UpgradeId = string;
export type MilestoneId = string;
export type PerkId = string;

/** Story act number (Junior -> Mid -> Senior). */
export type ActNumber = 1 | 2 | 3;

/** Player career level corresponding to the current act. */
export type CareerLevel = "junior" | "mid" | "senior";

/** Canonical bug categories defined in spec-v1.md §2. */
export type BugType =
  | "hallucinated_import"
  | "off_by_one"
  | "null_check"
  | "missing_await"
  | "type_escape"
  | "deleted_tests"
  | "hardcoded_secret"
  | "stub"
  | "n_plus_one"
  | "agent_wandered";

/** Severity weight used for incident hazard and impact calculations. */
export type BugSeverity = "minor" | "major" | "critical";

/** Diff classification for a rendered line of TypeScript inside a hunk. */
export type CodeLineKind = "add" | "remove" | "context";

/** Lifecycle stage of an editor diff hunk. */
export type HunkStatus = "streaming" | "pending" | "reviewing" | "accepted" | "fixed";

/** Ordered stages on the delivery pipeline conveyor. */
export type PipelineStage = "ci" | "review" | "merge" | "deploy";

/** Operational status of a pull request card on the conveyor. */
export type PullRequestStatus = "active" | "waiting_manual" | "bounced";

/** Reviewer assigned to a pull request during the review stage. */
export type PrReviewer = "priya" | "bot" | "none";

/** Pipeline entity that caught a bug and bounced a PR. */
export type BugCatcher = "ci" | "priya" | "bot";

/** Upgrade tab categories matching the currency tabs. */
export type UpgradeCategory = "tools" | "skills" | "practices";

/** Opt-in risk/gamble feature toggles. */
export type ToggleFeatureKey = "yoloMode" | "fridayDeploys";

/** Player choice after identifying root-cause log lines in an incident. */
export type IncidentResolution = "rollback" | "hotfix";

/** MTTR performance tier awarded after resolving an incident. */
export type IncidentTier = "S" | "A" | "B" | "C";

/** Canonical identifier for the two V1 story endings (spec-v1.md §6). */
export type GameEndingId = "ending_lgtm_chaos" | "ending_review_true";

/** Player's finale decision on The PR (10,482 files changed). */
export type FinaleEndingChoice = "lgtm" | "review";

/** Interactive ours/theirs choice when Swarm lanes collide on the same file. */
export type MergeConflictSide = "ours" | "theirs";

/** Minigame archetype driven by each Act boss climax event (spec-v1.md §5). */
export type BossMinigameKind =
  | "live_demo_sprint"
  | "merge_conflict_gauntlet"
  | "audit_secret_hunt"
  | "multi_stage_sev1"
  | "launch_day_traffic"
  | "the_pr_finale";

/** Single line of syntax-highlighted fake TypeScript inside a hunk. */
export interface CodeLine {
  readonly lineNumber: number;
  readonly kind: CodeLineKind;
  readonly text: string;
  readonly fixedText?: string;
  readonly fixedKind?: CodeLineKind;
}

/** Bug hidden inside a hunk or pull request prior to production escape. */
export interface HunkBug {
  readonly id: string;
  readonly bugType: BugType;
  readonly severity: BugSeverity;
  readonly lineIndex: number;
  readonly tell: string;
}

/** Diff summary override for hunks touching an unrelated file. */
export interface HunkDiffStat {
  readonly added: number;
  readonly removed: number;
}

/** Diff block streamed into the editor by the active AI model. */
export interface EditorHunk {
  readonly id: string;
  readonly laneIndex: number;
  readonly ticketId: TicketId;
  readonly templateId: string;
  readonly filePath: string;
  readonly lines: readonly CodeLine[];
  readonly status: HunkStatus;
  readonly streamProgress: Ratio;
  readonly bug: HunkBug | null;
  readonly reviewedByPlayer: boolean;
  readonly createdAtSec: Seconds;
  readonly stallRemainingSec?: Seconds;
  readonly reviewPenaltySec?: Seconds;
  readonly diffStatOverride?: HunkDiffStat;
}

/** Previously LGTM'd hunk queued for optional review during rate-limit downtime. */
export interface QueuedReviewItem {
  readonly id: string;
  readonly hunkId: string;
  readonly commitHash: string;
  readonly prId: string | null;
  readonly ticketId: TicketId;
  readonly lines: readonly CodeLine[];
  readonly bug: HunkBug | null;
  readonly queuedAtSec: Seconds;
}

/** Details explaining why a pull request bounced back from CI or review. */
export interface PrBounceInfo {
  readonly bugType: BugType | null;
  readonly caughtBy: BugCatcher;
  readonly isFlaky: boolean;
}

/** Pull request card traveling through CI, review, merge, and deploy. */
export interface PullRequest {
  readonly id: string;
  readonly ticketId: TicketId;
  readonly commitHashes: readonly string[];
  readonly stage: PipelineStage;
  readonly stageRemainingSec: Seconds;
  readonly stageDurationSec: Seconds;
  readonly status: PullRequestStatus;
  readonly ciChecksPassed: number;
  readonly ciChecksTotal: number;
  readonly bugs: readonly HunkBug[];
  readonly reviewer: PrReviewer;
  readonly bounce: PrBounceInfo | null;
}

/** Entry in the visible local git commit history. */
export interface GitCommit {
  readonly hash: string;
  readonly message: string;
  readonly ticketId: TicketId;
  readonly createdAtSec: Seconds;
  readonly reviewed: boolean;
}

/** Escaped bug sitting in production waiting to fire as an incident. */
export interface LatentBug {
  readonly id: string;
  readonly bugType: BugType;
  readonly severity: BugSeverity;
  readonly ticketId: TicketId;
  readonly introducedAtSec: Seconds;
}

/** Temporary rollback window disabling a shipped ticket's revenue contribution. */
export interface RolledBackTicket {
  readonly ticketId: TicketId;
  readonly untilSec: Seconds;
}

/** Scrollable log row inside the incident triage minigame. */
export interface IncidentLogLine {
  readonly index: number;
  readonly text: string;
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
  readonly createdAtSec: Seconds;
  readonly remainingSec: Seconds;
  readonly durationSec: Seconds;
}

/** Category of timed mini-challenge launched by accepting a coworker DM decision. */
export type ChallengeKind = "eod_demo" | "review_sprint" | "skip_tests";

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
