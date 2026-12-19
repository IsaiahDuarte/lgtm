import type { Ratio, Seconds } from "./units";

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

/** Alias for BugType used by ReviewAutoScanned and V4 UI contracts. */
export type BugKind = BugType;

/** Severity weight used for incident hazard and impact calculations. */
export type BugSeverity = "minor" | "major" | "critical";

/** Diff classification for a rendered line of TypeScript inside a hunk. */
export type CodeLineKind = "add" | "remove" | "context";

/** Lifecycle stage of an editor diff hunk. */
export type HunkStatus = "streaming" | "pending" | "reviewing" | "accepted" | "fixed";

/** Per-hunk visual block state on the active PR card (never leaks hidden bugs). */
export type ActivePrBlockState =
  "pending" | "accepted_unreviewed" | "reviewed_clean" | "bug_caught";

/** Single hunk block tracked for the active PR card across commits. */
export interface ActivePrBlock {
  readonly hunkId: string;
  readonly state: ActivePrBlockState;
}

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

/** Deterministic risk classification for a single rendered EditorHunk. */
export type HunkRiskTag = "boilerplate" | "logic" | "risky";

/** Era 2 Foreman / Era 3 Org handoff status stamped on a hunk by a Reviewer seat. */
export type HunkHandoffState = "unreviewed" | "approved" | "flagged";

/** Teraflop model tier role identifier used on hunk handoff metadata without cyclic imports. */
export type HunkReviewerTier = "starter" | "fast" | "workhorse" | "heavy" | "flagship";

/** Reviewer handoff metadata persisted optionally on an EditorHunk. */
export interface HunkHandoffMeta {
  readonly reviewedByTier: HunkReviewerTier;
  readonly handoffState: HunkHandoffState;
  readonly confidence: Ratio;
  readonly reviewerNote?: string;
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
  readonly autoScannedBugFixed?: boolean;
  readonly reviewedLines?: number;
  readonly reviewPaid?: boolean;
  readonly riskTag?: HunkRiskTag;
  readonly autoFixedByRule?: string;
  readonly handoff?: HunkHandoffMeta;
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

export type {
  ActiveBossState,
  ActiveChallengeState,
  ActiveEvent,
  BossSecretLine,
  ChallengeKind,
  EndingState,
  GoldenPromptState,
  IncidentLogKind,
  IncidentLogLine,
  IncidentState,
  JobHopOfferState,
  MergeConflictState,
  PendingEventWarning,
} from "./domain-types-events";
