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
  it("stores at most 1 normal banner per calmBannerCooldownSec, replaces prior normal banner, and preserves urgent alerts", () => {
    const cooldown = CORE_TUNING.squawk.calmBannerCooldownSec;
    const early = {
      ...createInitialState(21),
      clock: { ...createInitialState(21).clock, elapsedSec: seconds(cooldown - 5) },
    };
    const tooEarly = triggerSquawk(early, { kind: "ambient_banter" }, undefined, PEEK_TEST_LINES);
    expect(tooEarly.state.squawk.activeBanners).toHaveLength(0);

    const ready = {
      ...tooEarly.state,
      clock: { ...tooEarly.state.clock, elapsedSec: seconds(cooldown + 1) },
    };
    const firstPeek = triggerSquawk(ready, { kind: "ambient_banter" }, undefined, PEEK_TEST_LINES);
    expect(firstPeek.state.squawk.activeBanners).toHaveLength(1);
    expect(firstPeek.state.squawk.activeBanners[0]?.priority).toBe("normal");
    expect(firstPeek.state.squawk.lastCalmBannerAtSec).toBe(seconds(cooldown + 1));

    // Within cooldown window -> no second calm peek
    const soon = {
      ...firstPeek.state,
      clock: { ...firstPeek.state.clock, elapsedSec: seconds(cooldown + 15) },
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
      clock: { ...withUrgent.state.clock, elapsedSec: seconds(cooldown * 2 + 5) },
    };
    const replaced = triggerSquawk(later, { kind: "deploy_clean" }, undefined, PEEK_TEST_LINES);
    const normals = replaced.state.squawk.activeBanners.filter((b) => b.priority === "normal");
    const urgents = replaced.state.squawk.activeBanners.filter((b) => b.priority === "urgent");
    expect(normals).toHaveLength(1);
    expect(urgents).toHaveLength(1);
    expect(normals[0]?.id).not.toBe(firstPeek.state.squawk.activeBanners[0]?.id);
  });

  it("never duplicates DM decisions into calm peeks and mutes bot peeks when Focus Filter is owned", () => {
    const cooldown = CORE_TUNING.squawk.calmBannerCooldownSec;
    const ready = {
      ...createInitialState(22),
      clock: { ...createInitialState(22).clock, elapsedSec: seconds(cooldown + 2) },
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
    const withFocus = {
      ...ready,
      upgrades: { ...ready.upgrades, tools: { dnd_mode: 1 } },
    };
    expect(
      triggerSquawk(withFocus, { kind: "deploy_clean" }, undefined, botDeployOnly).state.squawk
        .activeBanners,
    ).toHaveLength(0);
    expect(
      triggerSquawk(withFocus, { kind: "ambient_banter" }, undefined, PEEK_TEST_LINES).state.squawk
        .activeBanners,
    ).toHaveLength(1);
  });
});
