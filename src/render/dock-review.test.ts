import { describe, expect, it } from "vitest";
import type { GameState } from "../core/state";
import { tokens } from "../core/units";
import { DOCK_BASE as base, GOLDEN, hunk, reviewingHunk, withHunks } from "./dock-fixtures";
import { buildDockModel } from "./dock-model";

describe("buildDockModel: review verbs", () => {
  it("offers Review -1 ◆ +XP (R) beside LGTM for an unreviewed pending hunk", () => {
    expect(buildDockModel(base).secondary).toBeNull();
    const pending = buildDockModel(withHunks(base, [hunk("pending")]));
    expect(pending.secondary).toEqual({
      focus: "review",
      hunkId: "h-pending",
      label: "Review",
      reward: "+XP",
      sub: "-1 ◆",
      key: "R",
      ariaLabel: "Review +XP, costs 1 token once. Checks the change line by line",
      command: { type: "ReviewStepLine", hunkId: "h-pending" },
      progress: null,
    });
  });

  it("rests Review flat with Need 1 ◆ (no command) when tokens run dry", () => {
    const broke = { ...base, currencies: { ...base.currencies, tokens: tokens(0.5) } };
    const secondary = buildDockModel(withHunks(broke, [hunk("pending")])).secondary;
    expect(secondary?.sub).toBe("Need 1 ◆");
    expect(secondary?.command).toBeNull();
    expect(secondary?.ariaLabel).toBe("Review +XP. Need 1 ◆");
  });

  it("makes Review free during an active Golden Prompt", () => {
    const golden: GameState = {
      ...base,
      events: { ...base.events, activeEvent: GOLDEN },
    };
    const secondary = buildDockModel(withHunks(golden, [hunk("pending")])).secondary;
    expect(secondary?.sub).toBe("Free");
    expect(secondary?.command).toEqual({ type: "ReviewStepLine", hunkId: "h-pending" });
  });

  it("keeps LGTM on the left and fills Review N/M in place on the right while stepping lines", () => {
    const model = buildDockModel(withHunks(base, [reviewingHunk(2, 5)]));
    expect(model.primary).toMatchObject({
      focus: "lgtm",
      label: "LGTM",
      reward: "+$2",
      sub: "Ship the rest",
      intent: {
        kind: "commands",
        commands: [{ type: "AcceptHunk", hunkId: "h-reviewing" }],
        thenOpenPr: false,
      },
    });
    expect(model.secondary).toMatchObject({
      focus: "reviewing",
      label: "Review 2/5",
      reward: "+XP",
      sub: "Next line",
      key: "R",
      command: { type: "ReviewStepLine", hunkId: "h-reviewing" },
    });
    expect(model.secondary?.progress).toBeCloseTo(0.4);
  });

  it("shows only LGTM for an auto-scanned hunk", () => {
    const scanned = { ...hunk("pending"), reviewedByPlayer: true };
    const model = buildDockModel(withHunks(base, [scanned]));
    expect(model.primary.label).toBe("LGTM");
    expect(model.secondary).toBeNull();
  });
});
