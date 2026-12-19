/**
 * Pure DomainEvent → screen-reader announcement mapping (engineering.md §10: ship, incident and
 * promotion are announced through an aria-live region). No DOM access, so it is unit-tested in node.
 */
import { getAchievement } from "../core/content/act23/achievements";
import { getActBoss, getGameEnding } from "../core/content/act23/bosses-endings";
import { getBugTypeDef } from "../core/content/bugs";
import { ALL_TICKETS, getUpgradeCopy } from "../core/content/catalog";
import { ACT1_MILESTONE_COPY } from "../core/content/copy";
import type { MilestoneCopyDef } from "../core/content/schemas";
import type { BugCatcher, BugType, CareerLevel } from "../core/domain-types";
import type { DomainEvent } from "../core/events";
import type { GameState, StatsState } from "../core/state";
import { V6_ANNOUNCEMENTS } from "./announcements-v6";
import { formatDollars, formatNumber } from "./format";

export type Politeness = "polite" | "assertive";

export interface Announcement {
  readonly text: string;
  readonly politeness: Politeness;
}

type EventMap = { readonly [E in DomainEvent as E["type"]]: E };
type EventType = keyof EventMap;
type AnnouncementTable = {
  readonly [K in EventType]?: (event: EventMap[K], state: GameState) => Announcement | null;
};

const TICKET_BY_ID: ReadonlyMap<string, { readonly number: number; readonly title: string }> =
  new Map(ALL_TICKETS.map((ticket) => [ticket.id, ticket]));
const MILESTONE_COPY: ReadonlyMap<string, MilestoneCopyDef> = new Map(
  Object.entries(ACT1_MILESTONE_COPY),
);

const BUG_LABELS: Readonly<Record<BugType, string>> = {
  hallucinated_import: "hallucinated import",
  off_by_one: "off-by-one",
  null_check: "missing null check",
  missing_await: "missing await",
  type_escape: "type escape",
  deleted_tests: "deleted tests",
  hardcoded_secret: "hardcoded secret",
  stub: "stubbed function",
  n_plus_one: "N+1 query",
  agent_wandered: "agent wandered off",
};

const CATCHER_LABELS: Readonly<Record<BugCatcher, string>> = {
  ci: "CI",
  priya: "Priya",
  bot: "the review bot",
};

const CAREER_LABELS: Readonly<Record<CareerLevel, string>> = {
  junior: "Junior Engineer",
  mid: "Mid-level Engineer",
  senior: "Senior Engineer",
};

const INCIDENT_RATIO_EXCEEDS = 0.15;
const INCIDENT_RATIO_MEETS = 0.4;

function polite(text: string): Announcement {
  return { text, politeness: "polite" };
}

/** Human label for a bug category; tolerant of a missing bug type (`null` → generic wording). */
export function bugLabel(bugType: BugType | null): string {
  return bugType === null ? "a bug" : BUG_LABELS[bugType];
}

/** Display title for a career level ("Mid-level Engineer"). */
export function careerLabel(level: CareerLevel): string {
  return CAREER_LABELS[level];
}

/** Milestone toast copy by id, or null for ids without Act 1 copy. */
export function milestoneCopy(milestoneId: string): MilestoneCopyDef | null {
  return MILESTONE_COPY.get(milestoneId) ?? null;
}

/** "#12 Blue button" for known Act 1-3 tickets (runtime `id#seq` too), or null when unknown. */
export function ticketLabel(ticketId: string): string | null {
  const ticket = TICKET_BY_ID.get(ticketId) ?? TICKET_BY_ID.get(ticketId.split("#")[0] ?? "");
  return ticket ? `#${String(ticket.number)} ${ticket.title}` : null;
}

/** Perf-review verdict from real stats: ratio of incidents to shipped features. */
export function perfReviewText(stats: StatsState): string {
  const shipped = stats.ticketsShipped;
  const incidents = stats.incidentsSurvived;
  const ratio = shipped > 0 ? incidents / shipped : 0;
  let verdict = "Needs more code review.";
  if (ratio <= INCIDENT_RATIO_EXCEEDS) verdict = "Exceeds expectations.";
  else if (ratio <= INCIDENT_RATIO_MEETS) verdict = "Meets expectations.";
  const featureWord = shipped === 1 ? "feature" : "features";
  const incidentWord = incidents === 1 ? "caused an incident" : "caused incidents";
  const incidentText =
    incidents === 1 ? `1 ${incidentWord}` : `${formatNumber(incidents)} ${incidentWord}`;
  return `Shipped ${formatNumber(shipped)} ${featureWord}. ${incidentText}. ${verdict}`;
}

const V1_ANNOUNCEMENTS: AnnouncementTable = {
  AchievementUnlocked: (event) =>
    polite(
      `Achievement unlocked: ${getAchievement(event.achievementId)?.title ?? "New achievement"}`,
    ),
  BossStarted: (event) => ({
    text: `Boss: ${getActBoss(event.bossId)?.name ?? "Boss fight"}. Reach ${formatNumber(event.target)} in ${formatNumber(event.durationSec)} seconds.`,
    politeness: "assertive",
  }),
  BossCompleted: (event) => {
    const name = getActBoss(event.bossId)?.name ?? "Boss";
    return polite(
      event.victory
        ? `${name} cleared! +${formatNumber(event.rewardXp)} XP`
        : `${name} got away. Try again soon.`,
    );
  },
  EndingReached: (event) =>
    polite(`Ending reached: ${getGameEnding(event.endingId)?.title ?? "The end"}`),
  LayoffsTriggered: () => ({
    text: "Layoffs at Bluefin. The backlog just doubled.",
    politeness: "assertive",
  }),
  MergeConflictTriggered: (event) =>
    event.resolved
      ? polite("Merge conflict resolved")
      : { text: "Merge conflict! Pick ours or theirs.", politeness: "assertive" },
  JobHopCompleted: () => polite("Welcome to Sprout. Your skills came with you."),
  ChallengeStarted: (event) =>
    polite(`Challenge started: ${event.title}. ${formatNumber(event.durationSec)} seconds.`),
  ChallengeCompleted: (event) => {
    const rewards: string[] = [];
    if (event.rewardDollars > 0) rewards.push(`+${formatDollars(event.rewardDollars)}`);
    if (event.rewardXp > 0) rewards.push(`+${formatNumber(event.rewardXp)} XP`);
    const suffix = rewards.length > 0 ? ` ${rewards.join(", ")}.` : "";
    return polite(`Goal met! ${event.title}.${suffix}`);
  },
  ChallengeFailed: (event) => polite(`Missed goal: ${event.title}.`),
};

const ANNOUNCEMENTS: AnnouncementTable = {
  TicketShipped: (event) => {
    const label = ticketLabel(event.ticketId) ?? "a feature";
    return polite(`Shipped ${label}, +${formatNumber(event.usersGained)} users`);
  },
  CommitLanded: (event) => polite(`Committed ${event.hash.slice(0, 7)}: ${event.message}`),
  IncidentTriggered: (event) => ({
    text: `Incident! ${getBugTypeDef(event.bugType).incidentSummary} ${event.errorCode}`,
    politeness: "assertive",
  }),
  IncidentResolved: (event) =>
    polite(
      `Incident resolved, tier ${event.tier}, +${formatNumber(event.lessonsEarned)} Lessons, +${formatNumber(event.xpEarned)} XP`,
    ),
  BugCaught: (event) => {
    const xpText = `+${formatNumber(event.xpEarned)} XP`;
    if (event.source === "review")
      return polite(`Bug caught and fixed: ${bugLabel(event.bugType)}, ${xpText}`);
    return polite(`Review fixed ${bugLabel(event.bugType)}, ${xpText}`);
  },
  ReviewCompletedClean: (event) => polite(`Code clean, +${formatNumber(event.xpEarned)} XP`),
  ReviewLineChecked: (event) => {
    const spentCount = Math.round(event.tokensSpent ?? 0);
    const spent = spentCount > 0 ? `, ${formatNumber(spentCount)} ◆ spent` : "";
    const noun = event.totalLines === 1 ? "line" : "lines";
    const progress = `${formatNumber(event.reviewedLines)} of ${formatNumber(event.totalLines)}`;
    return polite(`${progress} ${noun} checked${spent}`);
  },
  HunkAccepted: (event) =>
    !event.viaLgtm && event.hadBug ? polite("Review missed a bug. It may bounce in CI.") : null,
  MilestoneAchieved: (event) => {
    const title = milestoneCopy(event.milestoneId)?.title ?? "Milestone";
    return polite(`Milestone: ${title}. +${formatDollars(event.rewardDollars)}`);
  },
  ActAdvanced: (event, state) =>
    polite(
      `Perf review: promoted to ${careerLabel(event.careerLevel)}. ${perfReviewText(state.stats)}`,
    ),
  FlowStateActivated: (event) =>
    polite(`Flow State for ${formatNumber(event.durationSec)} seconds`),
  GoldenPromptSpawned: () => polite("Golden Prompt appeared. Tap it!"),
  UpgradePurchased: (event) => {
    const name = getUpgradeCopy(event.upgradeId)?.name ?? "Upgrade";
    return polite(`Bought ${name}, level ${String(event.newLevel)}`);
  },
  PrBounced: (event) =>
    polite(
      event.isFlaky
        ? `PR bounced by ${CATCHER_LABELS[event.caughtBy]}: flaky test`
        : `PR bounced by ${CATCHER_LABELS[event.caughtBy]}: ${bugLabel(event.bugType)}`,
    ),
  ...V1_ANNOUNCEMENTS,
  ...V6_ANNOUNCEMENTS,
};

function announceTyped<K extends EventType>(
  type: K,
  event: EventMap[K],
  state: GameState,
): Announcement | null {
  const toAnnouncement = ANNOUNCEMENTS[type];
  return toAnnouncement ? toAnnouncement(event, state) : null;
}

/** Short announcement for events worth speaking; `null` for everything else. */
export function announcementForEvent(event: DomainEvent, state: GameState): Announcement | null {
  return announceTyped(event.type, event, state);
}
