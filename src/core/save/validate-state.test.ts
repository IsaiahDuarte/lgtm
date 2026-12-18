import { describe, expect, it } from "vitest";
import { createInitialState } from "../state";
import { validateGameState } from "./validate-state";

describe("validateGameState complex state and section rejection", () => {
  it("validates IncidentState, bounced PullRequest, and Squawk state with clamping", () => {
    const result = validateGameState({
      rng: { seed: 55, counter: 3, streams: { ci: 2 } },
      pipeline: {
        pullRequests: [
          {
            id: "pr-1",
            ticketId: "t-1",
            commitHashes: ["abc1234"],
            stage: "review",
            stageRemainingSec: 3,
            stageDurationSec: 10,
            status: "bounced",
            ciChecksPassed: 99,
            ciChecksTotal: 3,
            bugs: [
              {
                id: "b-1",
                bugType: "hardcoded_secret",
                severity: "critical",
                lineIndex: 0,
                tell: "api key",
              },
            ],
            reviewer: "priya",
            bounce: { bugType: "hardcoded_secret", caughtBy: "priya", isFlaky: false },
          },
          {
            id: "pr-2",
            ticketId: "t-2",
            commitHashes: ["def5678"],
            stage: "ci",
            stageRemainingSec: 2,
            stageDurationSec: 5,
            status: "bounced",
            ciChecksPassed: 1,
            ciChecksTotal: 3,
            bugs: [],
            reviewer: "none",
            bounce: { bugType: null, caughtBy: "ci", isFlaky: true },
          },
        ],
        gitHistory: [],
      },
      prod: {
        latentBugs: [],
        rolledBack: [],
        coverageDebt: 2.4,
      },
      events: {
        activeEvent: {
          kind: "incident",
          id: "inc-1",
          bugId: "b-1",
          ticketId: "t-1",
          bugType: "stub",
          severity: "major",
          errorCode: "ERR_500",
          startedAtSec: 100,
          elapsedSec: 5,
          logLines: [{ index: 0, text: "ERR_500 boom", isRootCause: true, tapped: false }],
          matchedCount: 9,
          requiredMatches: 3,
          phase: "triage",
        },
        pendingWarning: null,
        activeChallenge: {
          id: "chal-1",
          kind: "review_sprint",
          title: "Priya's Audit",
          description: "Review 2 hunks cleanly or catch 1 bug!",
          remainingSec: 25,
          durationSec: 40,
          progress: 9,
          target: 2,
          rewardDollars: 12,
          rewardXp: 22,
        },
        nextGoldenPromptAtSec: 250,
        lastIncidentAtSec: null,
      },
      squawk: {
        channels: {
          general: {
            unreadCount: 2,
            mentionCount: 1,
            messages: [
              {
                id: "m-1",
                sender: "dana",
                lineId: "l-1",
                createdAtSec: 5,
                reactions: { fire: 1 },
              },
            ],
          },
        },
        roster: { priya: "ooo" },
        activeBanners: [
          {
            id: "b-1",
            messageId: "m-1",
            channelId: "general",
            sender: "dana",
            lineId: "l-1",
            count: 0,
            createdAtSec: 5,
            priority: "urgent",
          },
        ],
        pendingDmDecision: {
          id: "d-1",
          kind: "skip_tests",
          sender: "marcus",
          lineId: "l-2",
          vars: { count: 2 },
          acceptLabel: "Yes",
          declineLabel: "No",
          createdAtSec: 6,
        },
        lastCalmBannerAtSec: null,
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.pipeline.pullRequests[0]?.ciChecksPassed).toBe(3);
    expect(result.value.pipeline.pullRequests[0]?.bounce?.caughtBy).toBe("priya");
    expect(result.value.pipeline.pullRequests[1]?.bounce).toEqual({
      bugType: null,
      caughtBy: "ci",
      isFlaky: true,
    });
    expect(result.value.prod.coverageDebt).toBe(1);
    expect(result.value.events.activeEvent?.kind).toBe("incident");
    if (result.value.events.activeEvent?.kind === "incident") {
      expect(result.value.events.activeEvent.matchedCount).toBe(3);
      expect(result.value.events.activeEvent.ticketId).toBe("t-1");
    }
    expect(result.value.events.activeChallenge?.kind).toBe("review_sprint");
    expect(result.value.events.activeChallenge?.progress).toBe(2);
    // Backwards compatibility: v1 saves omitting events.activeChallenge default to null
    const legacy = validateGameState({
      rng: { seed: 7, counter: 0, streams: {} },
      events: { activeEvent: null, pendingWarning: null, nextGoldenPromptAtSec: 120 },
    });
    expect(legacy.ok).toBe(true);
    if (legacy.ok) expect(legacy.value.events.activeChallenge).toBeNull();
    expect(result.value.squawk.activeBanners[0]?.count).toBe(1);
    expect(result.value.squawk.roster.priya).toBe("ooo");
    expect(result.value.squawk.roster.dana).toBe("online");
  });

  it("rejects non-object root, bad rng, bad sections, and prototype-polluting keys", () => {
    const base = createInitialState(10);
    const badPayloads: readonly unknown[] = [
      null,
      [],
      {},
      { rng: "bad" },
      { rng: { seed: 1, counter: "x" } },
      { rng: { seed: 1, streams: "bad" } },
      { rng: { seed: 1, streams: { ci: "bad" } } },
      { ...base, nextEntitySeq: "1" },
      { ...base, clock: "bad" },
      { ...base, clock: { elapsedSec: "bad" } },
      { ...base, clock: { dayTimeSec: "bad" } },
      { ...base, clock: { tickCount: "bad" } },
      { ...base, currencies: "bad" },
      { ...base, currencies: { tokenCap: "bad" } },
      { ...base, currencies: { tokenRefillPerSec: "bad" } },
      { ...base, currencies: { xp: "bad" } },
      { ...base, currencies: { lessons: "bad" } },
      { ...base, product: { users: "bad" } },
      { ...base, product: { arr: "bad" } },
      { ...base, product: { dollarsPerSec: "bad" } },
      { ...base, prestige: { lifetimeArr: "bad" } },
      { ...base, prestige: { hops: "bad" } },
      { ...base, prestige: { perks: [123] } },
      { ...base, model: { activeModelId: 9 } },
      { ...base, model: { availableModelIds: "bad" } },
      { ...base, model: { unlockedModelIds: [false] } },
      { ...base, sprint: { activeTicketId: 5 } },
      { ...base, sprint: { ticketsCompleted: "bad" } },
      { ...base, sprint: { hunksCommittedInTicket: "bad" } },
      { ...base, sprint: { hunksRequiredForTicket: "bad" } },
      { ...base, sprint: { backlogOrder: "bad" } },
      { ...base, sprint: { backlogIndex: "bad" } },
      { ...base, sprint: { shippedTicketIds: "bad" } },
      { ...base, flow: { meter: "bad" } },
      { ...base, flow: { activeRemainingSec: "bad" } },
      { ...base, flow: { durationSec: "bad" } },
      { ...base, upgrades: { tools: "bad" } },
      { ...base, upgrades: { tools: { constructor: 1 } } },
      { ...base, upgrades: { tools: { a: "bad" } } },
      { ...base, upgrades: { skills: "bad" } },
      { ...base, upgrades: { practices: "bad" } },
      { ...base, upgrades: { toggles: "bad" } },
      { ...base, upgrades: { toggles: { yoloMode: "yes" } } },
      { ...base, upgrades: { toggles: { fridayDeploys: 1 } } },
      { ...base, story: { firedBeatIds: "bad" } },
      { ...base, story: { layoffsOccurred: "no" } },
      { ...base, tutorial: { dismissedTips: "bad" } },
      { ...base, tutorial: { ghostSwipeShown: 1 } },
      { ...base, tutorial: { firstIncidentScripted: 1 } },
      { ...base, tutorial: { introCompleted: "yes" } },
      { ...base, tutorial: { dismissedStepIds: "bad" } },
      { ...base, settings: { easyMode: "no" } },
      { ...base, stats: { hunksAccepted: "bad" } },
      { ...base, stats: { deadTimeSec: "bad" } },
      { ...base, stats: { activeTimeSec: "bad" } },
      { ...base, stats: { achievedMilestones: "bad" } },
      { ...base, events: { ...base.events, activeChallenge: "bad" } },
      { ...base, events: { ...base.events, activeChallenge: { id: "c1", kind: "bogus" } } },
    ];
    for (const payload of badPayloads) {
      expect(validateGameState(payload).ok).toBe(false);
    }
  });
});
