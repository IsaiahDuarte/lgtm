import { describe, expect, it } from "vitest";
import { CORE_TUNING } from "../content/events";
import type { SquawkLineDef } from "../content/schemas";
import { createInitialState } from "../state";
import { seconds } from "../units";
import { triggerSquawk } from "./squawk";

const PEEK_TEST_LINES: readonly SquawkLineDef[] = [
  {
    id: "sq-peek-dana",
    act: 1,
    channelId: "general",
    sender: "dana",
    maskedText: "Everyone check out the new chart!",
    isBannerWorthy: false,
    priority: "normal",
    trigger: { kind: "ambient_banter" },
  },
  {
    id: "sq-peek-dana-2",
    act: 1,
    channelId: "general",
    sender: "dana",
    maskedText: "Board deck slides are looking crisp.",
    isBannerWorthy: false,
    priority: "normal",
    trigger: { kind: "ambient_banter" },
  },
  {
    id: "sq-peek-priya",
    act: 1,
    channelId: "deploys",
    sender: "priya",
    maskedText: "clean deploy.",
    isBannerWorthy: false,
    priority: "normal",
    trigger: { kind: "deploy_clean" },
  },
  {
    id: "sq-peek-priya-2",
    act: 1,
    channelId: "deploys",
    sender: "priya",
    maskedText: "prod looks steady.",
    isBannerWorthy: false,
    priority: "normal",
    trigger: { kind: "deploy_clean" },
  },
  {
    id: "sq-peek-buggy",
    act: 1,
    channelId: "deploys",
    sender: "priya",
    maskedText: "who approved this",
    isBannerWorthy: true,
    priority: "normal",
    trigger: { kind: "deploy_buggy" },
  },
  {
    id: "sq-peek-flow",
    act: 1,
    channelId: "eng",
    sender: "priya",
    maskedText: "nobody ping them. they're in Flow State.",
    isBannerWorthy: false,
    priority: "normal",
    trigger: { kind: "flow_activated" },
  },
  {
    id: "sq-peek-rate-limit",
    act: 1,
    channelId: "dm:priya",
    sender: "priya",
    maskedText: "out of tokens? the review queue is right there",
    isBannerWorthy: true,
    priority: "normal",
    trigger: { kind: "rate_limited" },
  },
  {
    id: "sq-peek-chal-win",
    act: 1,
    channelId: "dm:marcus",
    sender: "marcus",
    maskedText: "Challenge crushed!",
    isBannerWorthy: true,
    priority: "normal",
    trigger: { kind: "challenge_completed", challengeKind: "prompt_sprint" },
  },
  {
    id: "sq-peek-urgent",
    act: 1,
    channelId: "incidents",
    sender: "pagerbell",
    maskedText: "Prod is on fire!",
    isBannerWorthy: true,
    priority: "urgent",
    trigger: { kind: "incident_start", scripted: false },
  },
  {
    id: "sq-peek-decision",
    act: 1,
    channelId: "dm:dana",
    sender: "dana",
    maskedText: "Ship by EOD?",
    isBannerWorthy: true,
    priority: "normal",
    trigger: { kind: "dm_decision", decisionKind: "eod_demo" },
    decision: { kind: "eod_demo", acceptLabel: "Yes", declineLabel: "No" },
  },
];

describe("rate-capped calm Squawk feed peeks", () => {
  it("surfaces first calm peek at firstCalmBannerSec, enforces calmBannerCooldownSec, and preserves urgent alerts", () => {
    const firstAt = CORE_TUNING.squawk.firstCalmBannerSec;
    const cooldown = CORE_TUNING.squawk.calmBannerCooldownSec;
    const early = {
      ...createInitialState(21),
      clock: { ...createInitialState(21).clock, elapsedSec: seconds(firstAt - 2) },
    };
    const tooEarly = triggerSquawk(early, { kind: "ambient_banter" }, undefined, PEEK_TEST_LINES);
    expect(tooEarly.state.squawk.activeBanners).toHaveLength(0);

    const ready = {
      ...tooEarly.state,
      clock: { ...tooEarly.state.clock, elapsedSec: seconds(firstAt) },
    };
    const firstPeek = triggerSquawk(ready, { kind: "ambient_banter" }, undefined, PEEK_TEST_LINES);
    expect(firstPeek.state.squawk.activeBanners).toHaveLength(1);
    expect(firstPeek.state.squawk.activeBanners[0]?.priority).toBe("normal");
    expect(firstPeek.state.squawk.lastCalmBannerAtSec).toBe(seconds(firstAt));

    // Within cooldown window -> no second calm peek
    const soon = {
      ...firstPeek.state,
      clock: { ...firstPeek.state.clock, elapsedSec: seconds(firstAt + cooldown - 5) },
    };
    const blocked = triggerSquawk(soon, { kind: "deploy_clean" }, undefined, PEEK_TEST_LINES);
    expect(blocked.state.squawk.activeBanners).toHaveLength(1);
    expect(blocked.state.squawk.activeBanners[0]?.id).toBe(
      firstPeek.state.squawk.activeBanners[0]?.id,
    );

    // Add urgent alert, then trigger another calm peek past cooldown -> replaces ONLY normal banner
    const withUrgent = triggerSquawk(
      blocked.state,
      { kind: "incident_start", scripted: false },
      undefined,
      PEEK_TEST_LINES,
    );
    expect(withUrgent.state.squawk.activeBanners).toHaveLength(2);
    const later = {
      ...withUrgent.state,
      clock: { ...withUrgent.state.clock, elapsedSec: seconds(firstAt + cooldown + 1) },
    };
    const replaced = triggerSquawk(later, { kind: "deploy_clean" }, undefined, PEEK_TEST_LINES);
    const normals = replaced.state.squawk.activeBanners.filter((b) => b.priority === "normal");
    const urgents = replaced.state.squawk.activeBanners.filter((b) => b.priority === "urgent");
    expect(normals).toHaveLength(1);
    expect(urgents).toHaveLength(1);
    expect(normals[0]?.id).not.toBe(firstPeek.state.squawk.activeBanners[0]?.id);
  });

  it("never duplicates DM decisions into calm peeks and always skips bot senders for calm peeks", () => {
    const firstAt = CORE_TUNING.squawk.firstCalmBannerSec;
    const ready = {
      ...createInitialState(22),
      clock: { ...createInitialState(22).clock, elapsedSec: seconds(firstAt + 2) },
    };
    const dmRes = triggerSquawk(
      ready,
      { kind: "dm_decision", decisionKind: "eod_demo" },
      undefined,
      PEEK_TEST_LINES,
    );
    expect(dmRes.state.squawk.pendingDmDecision).not.toBeNull();
    expect(dmRes.state.squawk.activeBanners).toHaveLength(0);

    const botDeployOnly: readonly SquawkLineDef[] = [
      {
        id: "sq-bot-deploy",
        act: 1,
        channelId: "deploys",
        sender: "deploy-bot",
        maskedText: "bot deploy",
        isBannerWorthy: false,
        priority: "normal",
        trigger: { kind: "deploy_clean" },
      },
    ];
    // Even without Focus Filter (dnd_mode), bot receipts never steal the calm peek slot
    expect(
      triggerSquawk(ready, { kind: "deploy_clean" }, undefined, botDeployOnly).state.squawk
        .activeBanners,
    ).toHaveLength(0);
    expect(
      triggerSquawk(ready, { kind: "deploy_clean" }, undefined, botDeployOnly).state.squawk
        .lastCalmBannerAtSec,
    ).toBeNull();
  });

  it("attaches calm peeks on cooldown for funny deploy, flow, rate-limit, and challenge-win triggers", () => {
    const cooldown = CORE_TUNING.squawk.calmBannerCooldownSec;
    let state = {
      ...createInitialState(23),
      clock: {
        ...createInitialState(23).clock,
        elapsedSec: seconds(CORE_TUNING.squawk.firstCalmBannerSec),
      },
    };
    const triggers = [
      { kind: "deploy_buggy" as const },
      { kind: "flow_activated" as const },
      { kind: "rate_limited" as const },
      { kind: "challenge_completed" as const, challengeKind: "prompt_sprint" as const },
    ];
    let prevBannerId: string | undefined;
    for (const trigger of triggers) {
      const res = triggerSquawk(state, trigger, undefined, PEEK_TEST_LINES);
      const banner = res.state.squawk.activeBanners.find((b) => b.priority === "normal");
      expect(banner).toBeDefined();
      expect(banner?.id).not.toBe(prevBannerId);
      prevBannerId = banner?.id;
      state = {
        ...res.state,
        clock: {
          ...res.state.clock,
          elapsedSec: seconds(res.state.clock.elapsedSec + cooldown + 1),
        },
      };
    }
  });
});
