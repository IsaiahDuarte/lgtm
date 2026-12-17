import { describe, expect, it } from "vitest";
import type { SquawkLineDef } from "../content/schemas";
import { createInitialState } from "../state";
import { step } from "../step";
import { seconds, tokens } from "../units";
import { triggerSquawk } from "./squawk";

const CALM_TEST_LINES: readonly SquawkLineDef[] = [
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
];

describe("Squawk messaging, banners, cooldowns, and DM decisions", () => {
  it("posts ordered game_start beat on first Tick and respects calm banner cooldown", () => {
    const base = createInitialState(1);
    const firstTick = step(base, { type: "Tick", dt: seconds(1) });
    expect(
      firstTick.events.some((e) => e.type === "SquawkMessagePosted" && e.channelId === "dm:dana"),
    ).toBe(true);
    expect(firstTick.events.some((e) => e.type === "SquawkBannerShown")).toBe(true);
    expect(firstTick.state.squawk.channels["dm:dana"]?.unreadCount).toBe(1);
    expect(firstTick.state.squawk.activeBanners).toHaveLength(1);

    // Second calm banner within cooldown posts message but suppresses banner
    const suppressed = triggerSquawk(
      firstTick.state,
      { kind: "ambient_banter" },
      undefined,
      CALM_TEST_LINES,
    );
    expect(suppressed.events.some((e) => e.type === "SquawkMessagePosted")).toBe(true);
    expect(suppressed.events.some((e) => e.type === "SquawkBannerShown")).toBe(false);

    // After calm cooldown passes, banner shows again
    const later = {
      ...suppressed.state,
      clock: { ...suppressed.state.clock, elapsedSec: seconds(40) },
    };
    const allowed = triggerSquawk(later, { kind: "ambient_banter" }, undefined, CALM_TEST_LINES);
    expect(allowed.events.some((e) => e.type === "SquawkBannerShown")).toBe(true);

    // During Flow State, calm banners are muted
    const inFlow = { ...later, flow: { ...later.flow, activeRemainingSec: seconds(8) } };
    const muted = triggerSquawk(inFlow, { kind: "ambient_banter" }, undefined, CALM_TEST_LINES);
    expect(muted.events.some((e) => e.type === "SquawkBannerShown")).toBe(false);
  });

  it("handles SquawkMarkChannelRead, SquawkDismissBanner, and SquawkAnswerDm cleanly", () => {
    const base = createInitialState(2);
    const first = step(base, { type: "Tick", dt: seconds(1) });
    const bannerId = first.state.squawk.activeBanners[0]?.id ?? "";

    const read = step(first.state, { type: "SquawkMarkChannelRead", channelId: "dm:dana" });
    expect(read.state.squawk.channels["dm:dana"]?.unreadCount).toBe(0);
    expect(read.state.squawk.channels["dm:dana"]?.mentionCount).toBe(0);

    const dismissed = step(read.state, { type: "SquawkDismissBanner", bannerId });
    expect(dismissed.state.squawk.activeBanners).toHaveLength(0);

    expect(
      step(dismissed.state, { type: "SquawkAnswerDm", decisionId: "missing", accept: true })
        .events[0],
    ).toEqual({ type: "CommandRejected", commandType: "SquawkAnswerDm", reason: "not_found" });

    const withReviewDm = {
      ...dismissed.state,
      squawk: {
        ...dismissed.state.squawk,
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
    expect(acceptedReview.events).toEqual([
      { type: "SquawkDmAnswered", decisionId: "dm-1", accepted: true },
    ]);
    expect(acceptedReview.state.currencies.xp).toBeGreaterThan(0);

    const withSkipDm = {
      ...dismissed.state,
      currencies: { ...dismissed.state.currencies, tokens: tokens(2) },
      squawk: {
        ...dismissed.state.squawk,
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
    expect(acceptedSkip.state.currencies.tokens).toBeGreaterThan(2);
    expect(acceptedSkip.state.prod.coverageDebt).toBeGreaterThan(0);

    const withDemoDm = {
      ...dismissed.state,
      squawk: {
        ...dismissed.state.squawk,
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
    const declined = step(withDemoDm, {
      type: "SquawkAnswerDm",
      decisionId: "dm-3",
      accept: false,
    });
    expect(declined.state.squawk.pendingDmDecision).toBeNull();
    expect(declined.state.currencies.xp).toBe(0);
  });

  it("supports ordered multi-line beats, urgent banner bypass, pool draws, and DM decision lines", () => {
    const customLines: readonly SquawkLineDef[] = [
      {
        id: "sq-beat-2",
        act: 1,
        channelId: "eng",
        sender: "priya",
        maskedText: "Second line",
        isBannerWorthy: false,
        priority: "normal",
        trigger: { kind: "first_ship" },
        beatId: "beat-ship",
        order: 2,
      },
      {
        id: "sq-beat-1",
        act: 1,
        channelId: "eng",
        sender: "dana",
        maskedText: "First line",
        isBannerWorthy: true,
        priority: "urgent",
        trigger: { kind: "first_ship" },
        beatId: "beat-ship",
        order: 1,
      },
      {
        id: "sq-pool-a",
        act: 1,
        channelId: "deploys",
        sender: "deploy-bot",
        maskedText: "Deployed {{ticketTitle}}",
        vars: ["ticketTitle"],
        isBannerWorthy: false,
        priority: "normal",
        trigger: { kind: "deploy_clean" },
      },
      {
        id: "sq-pool-b",
        act: 1,
        channelId: "deploys",
        sender: "deploy-bot",
        maskedText: "Shipped {{ticketTitle}}",
        vars: ["ticketTitle"],
        isBannerWorthy: false,
        priority: "normal",
        trigger: { kind: "deploy_clean" },
      },
      {
        id: "sq-dm-dec",
        act: 1,
        channelId: "dm:marcus",
        sender: "marcus",
        maskedText: "Ship by EOD?",
        isBannerWorthy: true,
        priority: "normal",
        trigger: { kind: "dm_decision", decisionKind: "eod_demo" },
        decision: { kind: "eod_demo", acceptLabel: "Yes", declineLabel: "No" },
      },
    ];

    const base = createInitialState(5);
    const beatRes = triggerSquawk(base, { kind: "first_ship" }, undefined, customLines);
    const engMsgs = beatRes.state.squawk.channels.eng?.messages ?? [];
    expect(engMsgs.map((m) => m.lineId)).toEqual(["sq-beat-1", "sq-beat-2"]);
    expect(beatRes.events.some((e) => e.type === "SquawkBannerShown")).toBe(true);
    expect(
      triggerSquawk(beatRes.state, { kind: "first_ship" }, undefined, customLines).events,
    ).toEqual([]);

    const poolRes = triggerSquawk(
      beatRes.state,
      { kind: "deploy_clean" },
      { ticketTitle: "Blue button" },
      customLines,
    );
    expect(poolRes.state.squawk.channels.deploys?.messages).toHaveLength(1);

    const dmRes = triggerSquawk(
      poolRes.state,
      { kind: "dm_decision", decisionKind: "eod_demo" },
      undefined,
      customLines,
    );
    const dmId = dmRes.state.squawk.pendingDmDecision?.id ?? "";
    expect(dmId.length).toBeGreaterThan(0);
    const answered = step(dmRes.state, { type: "SquawkAnswerDm", decisionId: dmId, accept: true });
    expect(answered.state.currencies.xp).toBeGreaterThan(0);

    expect(
      step(answered.state, { type: "SquawkMarkChannelRead", channelId: "general" }).state,
    ).toBe(answered.state);
    expect(
      step(answered.state, { type: "SquawkDismissBanner", bannerId: "nope" }).events[0],
    ).toEqual({
      type: "CommandRejected",
      commandType: "SquawkDismissBanner",
      reason: "not_found",
    });

    const withOffer = {
      ...answered.state,
      squawk: {
        ...answered.state.squawk,
        pendingDmDecision: {
          id: "dm-offer",
          kind: "job_offer" as const,
          sender: "priya" as const,
          lineId: "sq-offer",
          acceptLabel: "Accept",
          declineLabel: "Stay",
          createdAtSec: seconds(5),
        },
      },
    };
    expect(
      step(withOffer, { type: "SquawkAnswerDm", decisionId: "dm-offer", accept: true }).events,
    ).toEqual([{ type: "SquawkDmAnswered", decisionId: "dm-offer", accepted: true }]);
  });
});
