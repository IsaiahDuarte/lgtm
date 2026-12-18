import { describe, expect, it } from "vitest";
import { CORE_TUNING } from "../content/events";
import type { SquawkLineDef } from "../content/schemas";
import { createInitialState } from "../state";
import { step } from "../step";
import { seconds, tokens } from "../units";
import { triggerSquawk } from "./squawk";

const TEST_POOL_LINES: readonly SquawkLineDef[] = [
  {
    id: "sq-calm-ping",
    act: 1,
    channelId: "dm:dana",
    sender: "dana",
    maskedText: "Quick sync?",
    isBannerWorthy: true,
    priority: "normal",
    trigger: { kind: "ambient_banter" },
  },
  {
    id: "sq-urgent-ping",
    act: 1,
    channelId: "incidents",
    sender: "pagerbell",
    maskedText: "Prod is on fire!",
    isBannerWorthy: true,
    priority: "urgent",
    trigger: { kind: "incident_start", scripted: false },
  },
  {
    id: "sq-pool-priya",
    act: 1,
    channelId: "deploys",
    sender: "priya",
    maskedText: "clean deploy.",
    isBannerWorthy: false,
    priority: "normal",
    trigger: { kind: "deploy_clean" },
  },
  {
    id: "sq-pool-bot",
    act: 1,
    channelId: "deploys",
    sender: "deploy-bot",
    maskedText: "deployed v1.",
    isBannerWorthy: false,
    priority: "normal",
    trigger: { kind: "deploy_clean" },
  },
  {
    id: "sq-pool-dana",
    act: 1,
    channelId: "deploys",
    sender: "dana",
    maskedText: "shipped!",
    isBannerWorthy: false,
    priority: "normal",
    trigger: { kind: "deploy_clean" },
  },
];

describe("Squawk messaging, banners, MarkAllRead, no-repeat, roster filter, and ambient cadence", () => {
  it("posts ordered game_start beat without leaking normal banners into activeBanners", () => {
    const base = createInitialState(1);
    const firstTick = step(base, { type: "Tick", dt: seconds(1) });
    expect(
      firstTick.events.some((e) => e.type === "SquawkMessagePosted" && e.channelId === "dm:dana"),
    ).toBe(true);
    expect(firstTick.state.squawk.channels["dm:dana"]?.unreadCount).toBe(1);
    // Normal-priority banners are no longer pushed into activeBanners (fixes state leak)
    expect(firstTick.state.squawk.activeBanners).toHaveLength(0);
    expect(firstTick.events.some((e) => e.type === "SquawkBannerShown")).toBe(false);

    // Urgent banners still attach cleanly and emit SquawkBannerShown
    const urgent = triggerSquawk(
      firstTick.state,
      { kind: "incident_start", scripted: false },
      undefined,
      TEST_POOL_LINES,
    );
    expect(urgent.state.squawk.activeBanners).toHaveLength(1);
    expect(urgent.events.some((e) => e.type === "SquawkBannerShown")).toBe(true);

    const bannerId = urgent.state.squawk.activeBanners[0]?.id ?? "";
    const dismissed = step(urgent.state, { type: "SquawkDismissBanner", bannerId });
    expect(dismissed.state.squawk.activeBanners).toHaveLength(0);
    expect(
      step(dismissed.state, { type: "SquawkDismissBanner", bannerId: "nope" }).events[0],
    ).toEqual({
      type: "CommandRejected",
      commandType: "SquawkDismissBanner",
      reason: "not_found",
    });
  });

  it("handles SquawkMarkChannelRead, SquawkMarkAllRead, and SquawkAnswerDm cleanly", () => {
    const base = createInitialState(2);
    const first = step(base, { type: "Tick", dt: seconds(1) });
    expect(first.state.squawk.channels["dm:dana"]?.unreadCount).toBe(1);
    expect(first.state.squawk.channels.general?.unreadCount).toBe(1);
    expect(first.state.squawk.channels["dm:priya"]?.unreadCount).toBe(1);

    const readOne = step(first.state, { type: "SquawkMarkChannelRead", channelId: "dm:dana" });
    expect(readOne.state.squawk.channels["dm:dana"]?.unreadCount).toBe(0);
    expect(readOne.state.squawk.channels.general?.unreadCount).toBe(1);

    const readAll = step(readOne.state, { type: "SquawkMarkAllRead" });
    expect(readAll.state.squawk.channels.general?.unreadCount).toBe(0);
    expect(readAll.state.squawk.channels["dm:priya"]?.unreadCount).toBe(0);
    expect(readAll.state.squawk.channels["dm:priya"]?.mentionCount).toBe(0);
    // Idempotent when already read
    expect(step(readAll.state, { type: "SquawkMarkAllRead" }).state).toBe(readAll.state);

    expect(
      step(readAll.state, { type: "SquawkAnswerDm", decisionId: "missing", accept: true })
        .events[0],
    ).toEqual({ type: "CommandRejected", commandType: "SquawkAnswerDm", reason: "not_found" });

    const withReviewDm = {
      ...readAll.state,
      squawk: {
        ...readAll.state.squawk,
        pendingDmDecision: {
          id: "dm-1",
          kind: "review_request" as const,
          sender: "priya" as const,
          lineId: "sq-dm",
          acceptLabel: "Review",
          declineLabel: "Later",
          createdAtSec: seconds(1),
        },
      },
    };
    const acceptedReview = step(withReviewDm, {
      type: "SquawkAnswerDm",
      decisionId: "dm-1",
      accept: true,
    });
    expect(acceptedReview.events[0]).toEqual({
      type: "SquawkDmAnswered",
      decisionId: "dm-1",
      accepted: true,
    });
    expect(acceptedReview.events.some((e) => e.type === "ChallengeStarted")).toBe(true);
    expect(acceptedReview.state.events.activeChallenge?.kind).toBe("review_sprint");

    const withSkipDm = {
      ...readAll.state,
      currencies: { ...readAll.state.currencies, tokens: tokens(2) },
      squawk: {
        ...readAll.state.squawk,
        pendingDmDecision: {
          id: "dm-2",
          kind: "skip_tests" as const,
          sender: "dana" as const,
          lineId: "sq-dm-2",
          acceptLabel: "Skip",
          declineLabel: "No",
          createdAtSec: seconds(2),
        },
      },
    };
    const acceptedSkip = step(withSkipDm, {
      type: "SquawkAnswerDm",
      decisionId: "dm-2",
      accept: true,
    });
    expect(acceptedSkip.state.events.activeChallenge?.kind).toBe("skip_tests");
    expect(acceptedSkip.state.prod.coverageDebt).toBeGreaterThan(0);

    const withDemoDm = {
      ...readAll.state,
      squawk: {
        ...readAll.state.squawk,
        pendingDmDecision: {
          id: "dm-3",
          kind: "eod_demo" as const,
          sender: "marcus" as const,
          lineId: "sq-dm-3",
          acceptLabel: "Ship it",
          declineLabel: "Pass",
          createdAtSec: seconds(3),
        },
      },
    };
    const acceptedDemo = step(withDemoDm, {
      type: "SquawkAnswerDm",
      decisionId: "dm-3",
      accept: true,
    });
    expect(acceptedDemo.state.events.activeChallenge?.kind).toBe("eod_demo");
    const declined = step(withDemoDm, {
      type: "SquawkAnswerDm",
      decisionId: "dm-3",
      accept: false,
    });
    expect(declined.state.squawk.pendingDmDecision).toBeNull();
    expect(declined.state.events.activeChallenge).toBeNull();
  });

  it("avoids repeating pool lines until exhausted and filters out ooo / laid_off senders", () => {
    let state = createInitialState(7);
    const seen: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const res = triggerSquawk(state, { kind: "deploy_clean" }, undefined, TEST_POOL_LINES);
      state = res.state;
      const msgs = state.squawk.channels.deploys?.messages ?? [];
      seen.push(msgs[msgs.length - 1]?.lineId ?? "");
    }
    expect(new Set(seen).size).toBe(3);
    expect(state.squawk.recentLineIds).toHaveLength(3);

    // Within duplicate-line cooldown, exhausted pool suppresses immediate repeats; after cooldown it wraps cleanly
    const blocked = triggerSquawk(state, { kind: "deploy_clean" }, undefined, TEST_POOL_LINES);
    expect(blocked.state.squawk.channels.deploys?.messages).toHaveLength(3);
    const afterCooldown = {
      ...state,
      clock: { ...state.clock, elapsedSec: seconds(CORE_TUNING.squawk.duplicateLineCooldownSec) },
    };
    const fourth = triggerSquawk(
      afterCooldown,
      { kind: "deploy_clean" },
      undefined,
      TEST_POOL_LINES,
    );
    expect(fourth.state.squawk.channels.deploys?.messages).toHaveLength(4);

    // Mark priya ooo and deploy-bot laid_off -> only dana can post
    const filteredBase = {
      ...createInitialState(8),
      squawk: {
        ...createInitialState(8).squawk,
        roster: {
          ...createInitialState(8).squawk.roster,
          priya: "ooo" as const,
          "deploy-bot": "laid_off" as const,
        },
      },
    };
    for (let i = 0; i < 4; i += 1) {
      const res = triggerSquawk(filteredBase, { kind: "deploy_clean" }, undefined, TEST_POOL_LINES);
      const msg = res.state.squawk.channels.deploys?.messages[0];
      expect(msg?.sender).toBe("dana");
    }
  });

  it("wires calm ambient_banter and dm_decision ticks and mutes bots with Focus Filter", () => {
    const activeBase = {
      ...createInitialState(9),
      clock: {
        ...createInitialState(9).clock,
        elapsedSec: seconds(CORE_TUNING.squawk.ambientBanterCooldownSec + 1),
      },
      stats: { ...createInitialState(9).stats, hunksAccepted: 2, careerTicketsShipped: 0 },
    };
    const banterTick = step(activeBase, { type: "Tick", dt: seconds(1) });
    expect(banterTick.state.squawk.lastAmbientBanterAtSec).not.toBeNull();
    expect(banterTick.state.squawk.recentLineIds.length).toBeGreaterThan(0);

    // Focus Filter (dnd_mode) mutes bot senders on ambient_banter
    const botOnly: readonly SquawkLineDef[] = [
      {
        id: "sq-bot-noise",
        act: 1,
        channelId: "deploys",
        sender: "deploy-bot",
        maskedText: "bot noise",
        isBannerWorthy: false,
        priority: "normal",
        trigger: { kind: "ambient_banter" },
      },
    ];
    const withFocus = {
      ...activeBase,
      upgrades: { ...activeBase.upgrades, tools: { dnd_mode: 1 } },
    };
    expect(triggerSquawk(withFocus, { kind: "ambient_banter" }, undefined, botOnly).events).toEqual(
      [],
    );

    // Past first ship + dmDecisionCooldownSec -> fires calm dm_decision
    const dmReady = {
      ...banterTick.state,
      clock: {
        ...banterTick.state.clock,
        elapsedSec: seconds(CORE_TUNING.squawk.dmDecisionCooldownSec + 5),
      },
      stats: { ...banterTick.state.stats, ticketsShipped: 1, careerTicketsShipped: 1 },
    };
    const dmTick = step(dmReady, { type: "Tick", dt: seconds(1) });
    expect(dmTick.state.squawk.pendingDmDecision).not.toBeNull();
    expect(dmTick.state.squawk.lastDmDecisionAtSec).not.toBeNull();
  });
});
