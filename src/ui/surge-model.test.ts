import { describe, expect, it } from "vitest";
import type { SurgeView } from "../core/selectors/v6-selectors";
import { dollars, seconds, users } from "../core/units";
import { surgeBandModel, surgeStructureKey, surgeSummaryText } from "./surge-model";

const frontPageView: SurgeView = {
  surgeId: "surge-1",
  kind: "front_page",
  title: "Front Page of Hacker Feed",
  sub: "Traffic x10",
  ratio: 0.68,
  remainingSec: seconds(31),
  durationSec: seconds(45),
  roast: { handle: "hn_critic", text: "Why not just use a spreadsheet?" },
  autoscale: { level: 1, max: 3, capturePct: 50, canTap: true, label: "Scale x2" },
  choice: null,
  usersGained: users(420),
  dollarsGained: dollars(1200),
};

const influencerView: SurgeView = {
  surgeId: "surge-2",
  kind: "influencer_bug",
  title: "An Influencer Tweeted Your Bug",
  sub: "Lean in or patch it",
  ratio: 0.7,
  remainingSec: seconds(14),
  durationSec: seconds(20),
  roast: { handle: "dev_fluencer", text: "Wait is this a feature?" },
  autoscale: null,
  choice: { pending: true, leanIn: "Lean in (+15% users)", patch: "Patch it (+20 XP)" },
  usersGained: users(0),
  dollarsGained: dollars(0),
};

describe("surge-model", () => {
  it("builds Front Page band copy, roast attribution, and autoscale labels", () => {
    const model = surgeBandModel(frontPageView, false);
    expect(model.titleShort).toBe("Front page");
    expect(model.detail).toBe("users ×10 · 50% captured");
    expect(model.detailShort).toBe("50%");
    expect(model.timer).toBe("0:31");
    expect(model.roast).toBe("“Why not just use a spreadsheet?” — hn_critic");
    expect(model.autoscale).toMatchObject({
      labelShort: "Scale ×2",
      fxShort: "(1/3)",
      labelLong: "Autoscale ×2 (1/3)",
      isMaxed: false,
      isDisabled: false,
    });
  });

  it("disables autoscale while paused by a takeover, on cooldown, or maxed at 3/3", () => {
    expect(surgeBandModel(frontPageView, true).autoscale?.isDisabled).toBe(true);
    const maxed: SurgeView = {
      ...frontPageView,
      autoscale: { level: 3, max: 3, capturePct: 100, canTap: false, label: "Maxed" },
    };
    expect(surgeBandModel(maxed, false).autoscale).toMatchObject({
      labelShort: "Maxed",
      labelLong: "Autoscale maxed",
      isMaxed: true,
      isDisabled: true,
    });
  });

  it("builds Influencer choice state and stable structure keys", () => {
    const pending = surgeBandModel(influencerView, false);
    expect(pending.titleShort).toBe("Influencer");
    expect(pending.detail).toBe("lean in or patch it");
    expect(pending.choice?.isPending).toBe(true);
    expect(surgeStructureKey(influencerView)).toBe("surge-2:influencer_bug:choose");

    const decided: SurgeView = {
      ...influencerView,
      choice: { pending: false, leanIn: "Lean in", patch: "Patch it" },
    };
    expect(surgeBandModel(decided, false).detail).toBe("decision made");
    expect(surgeStructureKey(decided)).toBe("surge-2:influencer_bug:run");
  });

  it("formats exit summary text and omits zero fields", () => {
    expect(surgeSummaryText(48200, 12100)).toBe("+48.2K users · +$12.1K");
    expect(surgeSummaryText(0, 500)).toBe("+$500");
    expect(surgeSummaryText(0, 0)).toBe("Traffic back to normal");
  });
});
