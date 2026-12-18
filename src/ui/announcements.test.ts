import { describe, expect, it } from "vitest";
import type { DomainEvent } from "../core/events";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { dollars, lessons, seconds, tokens, users, xp, arr } from "../core/units";
import {
  announcementForEvent,
  bugLabel,
  milestoneCopy,
  perfReviewText,
  ticketLabel,
} from "./announcements";

const state = createInitialState(1);

function textFor(event: DomainEvent, from: GameState = state): string | null {
  return announcementForEvent(event, from)?.text ?? null;
}

describe("announcementForEvent", () => {
  it("announces shipped tickets with number, title and users", () => {
    const text = textFor({
      type: "TicketShipped",
      ticketId: "t-01-blue-button",
      prId: "pr-1",
      usersGained: users(12),
      arrGained: arr(0),
      escapedBugCount: 0,
    });
    expect(text).toMatch(/^Shipped #1 .+, \+12 users$/);
  });

  it("falls back to generic wording for unknown tickets", () => {
    const text = textFor({
      type: "TicketShipped",
      ticketId: "t-unknown",
      prId: "pr-1",
      usersGained: users(3),
      arrGained: arr(0),
      escapedBugCount: 0,
    });
    expect(text).toBe("Shipped a feature, +3 users");
  });

  it("makes incidents assertive and includes the error code", () => {
    const result = announcementForEvent(
      {
        type: "IncidentTriggered",
        incidentId: "inc-1",
        bugType: "null_check",
        severity: "minor",
        errorCode: "ERR_NULL_DEREF",
      },
      state,
    );
    expect(result?.politeness).toBe("assertive");
    expect(result?.text).toContain("ERR_NULL_DEREF");
  });

  it("summarises incident resolution with tier and lessons", () => {
    const text = textFor({
      type: "IncidentResolved",
      incidentId: "inc-1",
      resolution: "rollback",
      tier: "A",
      lessonsEarned: lessons(3),
      xpEarned: xp(20),
    });
    expect(text).toBe("Incident resolved, tier A, +3 Lessons, +20 XP");
  });

  it("announces Eagle Eye taps and review-scan catches with the bug and XP", () => {
    const caught = {
      type: "BugCaught",
      hunkId: "h-1",
      bugType: "off_by_one",
      source: "review",
      xpEarned: xp(12),
    } as const;
    expect(textFor(caught)).toBe("Bug caught and fixed: off-by-one, +12 XP");
    expect(textFor({ ...caught, source: "skim" })).toBe("Review fixed off-by-one, +12 XP");
    expect(textFor({ type: "ReviewCompletedClean", hunkId: "h-1", xpEarned: xp(4) })).toBe(
      "Code clean, +4 XP",
    );
  });

  it("speaks each line-by-line review step and a review that missed, but not a plain LGTM", () => {
    const step = {
      type: "ReviewLineChecked",
      hunkId: "h-1",
      reviewedLines: 2,
      totalLines: 5,
      tokensSpent: tokens(1),
    } as const;
    expect(textFor(step)).toBe("2 of 5 lines checked, 1 ◆ spent");
    expect(
      textFor({ type: "ReviewLineChecked", hunkId: "h-1", reviewedLines: 3, totalLines: 5 }),
    ).toBe("3 of 5 lines checked");
    expect(textFor({ type: "ReviewLineMiss", hunkId: "h-1", lineIndex: 2 })).toBeNull();
    const accepted = {
      type: "HunkAccepted",
      hunkId: "h-1",
      viaLgtm: false,
      hadBug: true,
      bountyDollars: dollars(1),
    } as const;
    expect(textFor(accepted)).toBe("Review missed a bug. It may bounce in CI.");
    expect(textFor({ ...accepted, viaLgtm: true })).toBeNull();
  });

  it("uses milestone copy titles and dollar rewards", () => {
    const text = textFor({
      type: "MilestoneAchieved",
      milestoneId: "m_first_commit",
      rewardDollars: dollars(25),
    });
    expect(text).toBe("Milestone: First Commit. +$25");
  });

  it("quotes real stats in the perf review on act advance", () => {
    const reviewed: GameState = {
      ...state,
      stats: { ...state.stats, ticketsShipped: 20, incidentsSurvived: 2 },
    };
    const text = textFor({ type: "ActAdvanced", from: 1, to: 2, careerLevel: "mid" }, reviewed);
    expect(text).toContain("Mid-level Engineer");
    expect(text).toContain("Shipped 20 features. 2 caused incidents. Exceeds expectations.");
  });

  it("covers flow, golden prompt, upgrades and bounced PRs", () => {
    expect(textFor({ type: "FlowStateActivated", durationSec: seconds(15) })).toBe(
      "Flow State for 15 seconds",
    );
    expect(textFor({ type: "GoldenPromptSpawned", eventId: "g-1" })).toContain("Golden Prompt");
    expect(
      textFor({
        type: "UpgradePurchased",
        category: "tools",
        upgradeId: "context_boost",
        newLevel: 2,
      }),
    ).toBe("Bought Context Boost, level 2");
    expect(
      textFor({ type: "PrBounced", prId: "pr-1", bugType: "stub", caughtBy: "ci", isFlaky: false }),
    ).toBe("PR bounced by CI: stubbed function");
    expect(
      textFor({ type: "PrBounced", prId: "pr-2", bugType: null, caughtBy: "ci", isFlaky: true }),
    ).toBe("PR bounced by CI: flaky test");
  });

  it("returns null for events that are not worth speaking", () => {
    expect(textFor({ type: "FlowStateEnded" })).toBeNull();
    expect(textFor({ type: "ReviewStarted", hunkId: "h-1" })).toBeNull();
  });
});

describe("announcement helpers", () => {
  it("labels bugs tolerantly", () => {
    expect(bugLabel(null)).toBe("a bug");
    expect(bugLabel("n_plus_one")).toBe("N+1 query");
  });

  it("looks up tickets and milestones by id", () => {
    expect(ticketLabel("nope")).toBeNull();
    expect(milestoneCopy("nope")).toBeNull();
    expect(milestoneCopy("m_first_ship")?.title).toBe("Shipped It");
  });

  it("grades perf reviews by incident ratio", () => {
    const base = state.stats;
    expect(perfReviewText({ ...base, ticketsShipped: 1, incidentsSurvived: 0 })).toBe(
      "Shipped 1 feature. 0 caused incidents. Exceeds expectations.",
    );
    expect(perfReviewText({ ...base, ticketsShipped: 10, incidentsSurvived: 3 })).toContain(
      "Meets expectations.",
    );
    expect(perfReviewText({ ...base, ticketsShipped: 2, incidentsSurvived: 1 })).toContain(
      "1 caused an incident. Needs more code review.",
    );
  });
});

describe("Acts 2-3 announcements", () => {
  it("announces achievements, bosses, endings, layoffs and merge conflicts", () => {
    expect(textFor({ type: "AchievementUnlocked", achievementId: "button_is_blue" })).toBe(
      "Achievement unlocked: Blue Button Energy",
    );
    const started = announcementForEvent(
      { type: "BossStarted", bossId: "act2_the_audit", target: 10, durationSec: seconds(60) },
      state,
    );
    expect(started).toEqual({
      text: "Boss: The Audit. Reach 10 in 60 seconds.",
      politeness: "assertive",
    });
    const done = {
      type: "BossCompleted",
      bossId: "act2_the_audit",
      rewardDollars: dollars(0),
      rewardXp: xp(50),
      rewardLessons: lessons(0),
      collectibleId: null,
    } as const;
    expect(textFor({ ...done, victory: true })).toBe("The Audit cleared! +50 XP");
    expect(textFor({ ...done, victory: false })).toBe("The Audit got away. Try again soon.");
    expect(textFor({ type: "EndingReached", endingId: "ending_review_true" })).toMatch(/^Ending/);
    expect(announcementForEvent({ type: "LayoffsTriggered" }, state)?.politeness).toBe("assertive");
    const conflict = { type: "MergeConflictTriggered", laneA: 0, laneB: 1 } as const;
    expect(textFor({ ...conflict, resolved: false })).toBe("Merge conflict! Pick ours or theirs.");
    expect(textFor({ ...conflict, resolved: true })).toBe("Merge conflict resolved");
    expect(
      textFor({
        type: "ChallengeStarted",
        challengeId: "chal-1",
        kind: "eod_demo",
        title: "CEO Demo Sprint",
        durationSec: seconds(45),
        target: 1,
        rewardDollars: dollars(40),
        rewardXp: xp(15),
      }),
    ).toBe("Challenge started: CEO Demo Sprint. 45 seconds.");
    expect(
      textFor({
        type: "ChallengeCompleted",
        challengeId: "chal-1",
        kind: "eod_demo",
        title: "CEO Demo Sprint",
        rewardDollars: dollars(40),
        rewardXp: xp(15),
      }),
    ).toBe("Goal met! CEO Demo Sprint. +$40, +15 XP.");
    expect(
      textFor({
        type: "ChallengeFailed",
        challengeId: "chal-2",
        kind: "review_sprint",
        title: "Priya's Audit",
      }),
    ).toBe("Missed goal: Priya's Audit.");
  });
});
