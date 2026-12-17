import { describe, expect, it } from "vitest";
import type { EditorHunk, PullRequest } from "../domain-types";
import { effectiveServerCapacity } from "../formulas";
import {
  effectiveIncidentMttrSec,
  effectiveIncidentUserLossPct,
  effectiveIncidentWarningSec,
  effectiveMaxInFlightPrs,
  effectiveTriageRequiredMatches,
} from "../formulas-v1";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { arr, ratio, seconds, users } from "../units";
import { applyOfflineCatchup } from "./offline";

describe("Mid/Senior Skills, Practices, and On-Call Bot offline catch-up", () => {
  it("applies Ops, Product, Delegation skills and Staging, Feature Flags, Canary, and Auto-Flow", () => {
    const base = createInitialState(60);
    const senior: GameState = {
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior" },
      product: { ...base.product, users: users(2000), arr: arr(120000) },
      flow: { meter: ratio(1), activeRemainingSec: seconds(0), durationSec: seconds(0) },
      upgrades: {
        tools: { merge_queue: 3, cloud_autoscale: 2, auto_flow: 1 },
        skills: {
          fast_mttr: 4,
          page_warning: 2,
          runbooks: 2,
          auto_rollback: 1,
          pricing_tiers: 2,
          viral_loop: 2,
          retention_shield: 2,
          perf_eye: 1,
          review_bot: 4,
          mentor_theo: 5,
        },
        practices: {
          staging_env: 1,
          feature_flags: 1,
          canary_deploys: 1,
          oncall_bot: 1,
        },
        toggles: { yoloMode: false, fridayDeploys: false },
      },
    };

    expect(effectiveMaxInFlightPrs(senior)).toBe(4);
    expect(effectiveServerCapacity(senior)).toBeGreaterThan(effectiveServerCapacity(base));
    expect(effectiveIncidentWarningSec(senior)).toBe(9);
    expect(effectiveIncidentMttrSec(senior, seconds(16))).toBeCloseTo(10, 2);
    expect(effectiveTriageRequiredMatches(senior)).toBe(1);
    expect(effectiveIncidentUserLossPct(senior, "critical", 1)).toBeLessThan(
      effectiveIncidentUserLossPct(base, "critical", 1),
    );

    const ticked = step(senior, { type: "Tick", dt: seconds(10) });
    expect(ticked.events.some((e) => e.type === "FlowStateActivated")).toBe(true);
    expect(ticked.state.currencies.xp).toBeCloseTo(10, 2);

    let stagingCaught = false;
    const n1Pr: PullRequest = {
      id: "pr-n1",
      ticketId: "t3-01-landing-page",
      commitHashes: ["a1"],
      stage: "ci",
      stageDurationSec: seconds(2),
      stageRemainingSec: seconds(0.5),
      status: "active",
      ciChecksPassed: 3,
      ciChecksTotal: 4,
      bugs: [
        {
          id: "b-n1",
          bugType: "n_plus_one",
          severity: "major",
          lineIndex: 0,
          tell: "await in map",
        },
      ],
      reviewer: "bot",
      bounce: null,
    };
    for (let seed = 1; seed <= 30; seed += 1) {
      const res = step(
        {
          ...senior,
          rng: createInitialState(seed).rng,
          pipeline: { ...senior.pipeline, pullRequests: [n1Pr] },
        },
        { type: "Tick", dt: seconds(1) },
      );
      if (res.events.some((e) => e.type === "PrBounced" && e.caughtBy === "ci")) {
        stagingCaught = true;
        break;
      }
    }
    expect(stagingCaught).toBe(true);

    const n1Hunk: EditorHunk = {
      id: "h-n1",
      laneIndex: 0,
      ticketId: "t3-01-landing-page",
      templateId: "ht-1",
      filePath: "src/plants.ts",
      lines: [
        {
          lineNumber: 1,
          kind: "add",
          text: "items.map(async () => db.find())",
          fixedText: "await db.findMany()",
        },
      ],
      status: "reviewing",
      streamProgress: ratio(1),
      bug: { id: "b-n1", bugType: "n_plus_one", severity: "major", lineIndex: 0, tell: "N+1" },
      reviewedByPlayer: false,
      createdAtSec: seconds(0),
    };
    const withoutPerfEye: GameState = {
      ...senior,
      upgrades: { ...senior.upgrades, skills: {} },
      editor: { ...senior.editor, hunks: [n1Hunk] },
    };
    const missed = step(withoutPerfEye, { type: "ReviewTapLine", hunkId: "h-n1", lineIndex: 0 });
    expect(missed.events).toEqual([{ type: "ReviewLineMiss", hunkId: "h-n1", lineIndex: 0 }]);
    const caught = step(
      { ...senior, editor: { ...senior.editor, hunks: [n1Hunk] } },
      { type: "ReviewTapLine", hunkId: "h-n1", lineIndex: 0 },
    );
    expect(caught.events.some((e) => e.type === "BugCaught" && e.bugType === "n_plus_one")).toBe(
      true,
    );

    const criticalIncState: GameState = {
      ...senior,
      events: {
        ...senior.events,
        activeEvent: {
          kind: "incident",
          id: "inc-crit",
          bugId: "b-sec",
          ticketId: "t3-01-landing-page",
          bugType: "hardcoded_secret",
          severity: "critical",
          errorCode: "ERR_SECRET_LEAK",
          startedAtSec: seconds(0),
          elapsedSec: seconds(2.5),
          logLines: [
            { index: 0, text: "ALERT [ERR_SECRET_LEAK]", isRootCause: true, tapped: false },
          ],
          matchedCount: 0,
          requiredMatches: 1,
          phase: "triage",
        },
      },
    };
    const autoRolled = step(criticalIncState, { type: "Tick", dt: seconds(1) });
    expect(
      autoRolled.events.some((e) => e.type === "IncidentResolved" && e.resolution === "rollback"),
    ).toBe(true);
    expect(autoRolled.state.stats.leakedKeysRotated).toBe(1);
  });

  it("handles offline catch-up cleanly with and without On-Call Bot", () => {
    const base = createInitialState(70);
    const withBug: GameState = {
      ...base,
      clock: { ...base.clock, act: 2, careerLevel: "mid" },
      product: { ...base.product, users: users(5000), arr: arr(360_000) },
      prod: {
        ...base.prod,
        latentBugs: [
          {
            id: "b-off",
            bugType: "hardcoded_secret",
            severity: "critical",
            ticketId: "t2-01-ai-summary-button",
            introducedAtSec: seconds(1),
          },
        ],
      },
    };

    const unhandled = applyOfflineCatchup(withBug, seconds(7200));
    expect(unhandled.summary.incidentCount).toBeGreaterThan(0);
    expect(unhandled.summary.autoRolledBack).toBe(false);
    expect(unhandled.summary.usersLost).toBeGreaterThan(0);
    expect(unhandled.state.stats.offlineCatchupsClaimed).toBe(1);

    const withBot: GameState = {
      ...withBug,
      upgrades: { ...withBug.upgrades, practices: { oncall_bot: 1 } },
    };
    const handled = applyOfflineCatchup(withBot, seconds(7200));
    expect(handled.summary.incidentCount).toBeGreaterThan(0);
    expect(handled.summary.autoRolledBack).toBe(true);
    expect(handled.summary.usersLost).toBe(0);

    const clean = applyOfflineCatchup(
      { ...withBug, prod: { ...withBug.prod, latentBugs: [] } },
      seconds(600),
    );
    expect(clean.summary.incidentCount).toBe(0);
    expect(clean.summary.usersLost).toBe(0);
    expect(clean.summary.dollarsEarned).toBeGreaterThan(0);
  });
});
