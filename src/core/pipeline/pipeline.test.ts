import { describe, expect, it } from "vitest";
import type { BugType, HunkBug, PullRequest } from "../domain-types";
import { isDeadTime } from "../selectors/selectors";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { hunkCount, seconds, tokens } from "../units";

function makeBug(bugType: BugType, id = "bug-1"): HunkBug {
  return { id, bugType, severity: "minor", lineIndex: 0, tell: "test tell" };
}

function makePr(overrides: Partial<PullRequest> = {}): PullRequest {
  return {
    id: "pr-1",
    ticketId: "t-01-blue-button",
    commitHashes: ["a1b2c3d"],
    stage: "ci",
    stageDurationSec: seconds(4),
    stageRemainingSec: seconds(4),
    status: "active",
    ciChecksPassed: 0,
    ciChecksTotal: 4,
    bugs: [],
    reviewer: "priya",
    bounce: null,
    ...overrides,
  };
}

describe("pipeline conveyor, CI, Priya review, bouncing, and shipping", () => {
  it("always catches hallucinated_import in CI even before ci_pipeline is owned", () => {
    const base = createInitialState(1);
    const withPr = {
      ...base,
      pipeline: {
        ...base.pipeline,
        pullRequests: [makePr({ bugs: [makeBug("hallucinated_import")] })],
      },
    };
    const bounced = step(withPr, { type: "Tick", dt: seconds(5) });
    expect(
      bounced.events.some((e) => e.type === "PrBounced" && e.caughtBy === "ci" && !e.isFlaky),
    ).toBe(true);
    expect(bounced.state.pipeline.pullRequests[0]?.status).toBe("bounced");
    expect(bounced.state.stats.bugsCaughtByCi).toBe(1);

    const fixed = step(bounced.state, { type: "FixBouncedPr", prId: "pr-1" });
    expect(fixed.state.pipeline.pullRequests[0]?.status).toBe("active");
    expect(fixed.state.pipeline.pullRequests[0]?.bugs).toHaveLength(0);
    expect(fixed.state.currencies.tokens).toBeLessThan(bounced.state.currencies.tokens);
  });

  it("applies practices, ciSkillCatchEffect (tdd_habit), and preserves real missing_await on flaky bounce", () => {
    const base = createInitialState(2);
    const withScanner = {
      ...base,
      upgrades: { ...base.upgrades, practices: { secret_scanner: 1 } },
      pipeline: {
        ...base.pipeline,
        pullRequests: [makePr({ bugs: [makeBug("hardcoded_secret")] })],
      },
    };
    const caughtSecret = step(withScanner, { type: "Tick", dt: seconds(5) });
    expect(
      caughtSecret.events.some(
        (e) => e.type === "PrBounced" && e.bugType === "hardcoded_secret" && !e.isFlaky,
      ),
    ).toBe(true);

    const withTdd = {
      ...base,
      upgrades: {
        ...base.upgrades,
        tools: { ci_pipeline: 1 },
        skills: { tdd_habit: 1, flaky_retry: 1 },
      },
      pipeline: { ...base.pipeline, pullRequests: [makePr({ bugs: [makeBug("stub")] })] },
    };
    const caughtStub = step(withTdd, { type: "Tick", dt: seconds(5) });
    expect(caughtStub.events.some((e) => e.type === "PrBounced" && e.bugType === "stub")).toBe(
      true,
    );

    // Flaky CI bounce emits bugType: null, isFlaky: true and FixBouncedPr must NOT delete a real missing_await bug
    let verifiedFlaky = false;
    for (let seed = 1; seed <= 60; seed += 1) {
      const s = {
        ...createInitialState(seed),
        upgrades: { ...createInitialState(seed).upgrades, tools: { ci_pipeline: 1 } },
        pipeline: {
          ...createInitialState(seed).pipeline,
          pullRequests: [makePr({ bugs: [makeBug("missing_await", "real-ma")] })],
        },
      };
      const res = step(s, { type: "Tick", dt: seconds(5) });
      const flakyEvt = res.events.find((e) => e.type === "PrBounced" && e.isFlaky);
      if (flakyEvt?.type === "PrBounced") {
        expect(flakyEvt.bugType).toBeNull();
        expect(res.state.stats.bugsCaughtByCi).toBe(0);
        const afterFix = step(res.state, { type: "FixBouncedPr", prId: "pr-1" });
        expect(afterFix.state.pipeline.pullRequests[0]?.bugs.map((b) => b.id)).toEqual(["real-ma"]);
        verifiedFlaky = true;
        break;
      }
    }
    expect(verifiedFlaky).toBe(true);
  });

  it("advances manual merge/deploy via ManualAdvancePr and auto-advances with auto_merge/auto_deploy", () => {
    const base = createInitialState(3);
    const withPr = { ...base, pipeline: { ...base.pipeline, pullRequests: [makePr()] } };

    const afterCi = step(withPr, { type: "Tick", dt: seconds(5) });
    expect(afterCi.state.pipeline.pullRequests[0]?.stage).toBe("review");

    const afterReview = step(afterCi.state, { type: "Tick", dt: seconds(7) });
    expect(afterReview.state.pipeline.pullRequests[0]?.stage).toBe("merge");
    expect(afterReview.state.pipeline.pullRequests[0]?.status).toBe("waiting_manual");

    const merged = step(afterReview.state, { type: "ManualAdvancePr", prId: "pr-1" });
    expect(merged.state.pipeline.pullRequests[0]?.stage).toBe("deploy");

    const shipped = step(merged.state, { type: "ManualAdvancePr", prId: "pr-1" });
    expect(shipped.events.some((e) => e.type === "TicketShipped")).toBe(true);
    expect(shipped.state.product.users).toBeGreaterThan(0);
    expect(shipped.state.product.arr).toBeGreaterThan(0);

    const autoBase = {
      ...createInitialState(4),
      upgrades: { ...createInitialState(4).upgrades, tools: { auto_merge: 1, auto_deploy: 1 } },
      pipeline: {
        ...createInitialState(4).pipeline,
        pullRequests: [makePr({ stage: "merge", stageRemainingSec: seconds(1.5) })],
      },
    };
    const autoMerged = step(autoBase, { type: "Tick", dt: seconds(2) });
    expect(autoMerged.state.pipeline.pullRequests[0]?.stage).toBe("deploy");
    const autoShipped = step(autoMerged.state, { type: "Tick", dt: seconds(3) });
    expect(autoShipped.events.some((e) => e.type === "TicketShipped")).toBe(true);
  });

  it("handles all BugEscapeOutcome variants on deploy and inserts authored t-bug-* tickets", () => {
    const base = createInitialState(5);
    const prWithEscapes = makePr({
      stage: "deploy",
      status: "waiting_manual",
      bugs: [
        makeBug("deleted_tests", "b1"),
        makeBug("stub", "b2"),
        makeBug("off_by_one", "b3"),
        makeBug("n_plus_one", "b4"),
        makeBug("hallucinated_import", "b5"),
      ],
    });
    const state = { ...base, pipeline: { ...base.pipeline, pullRequests: [prWithEscapes] } };
    const shipped = step(state, { type: "ManualAdvancePr", prId: "pr-1" });

    expect(shipped.state.prod.coverageDebt).toBeCloseTo(0.15);
    expect(shipped.state.prod.latentBugs.map((b) => b.bugType)).toEqual([
      "off_by_one",
      "n_plus_one",
    ]);
    expect(shipped.state.sprint.backlogOrder[1]).toMatch(/^t-bug-.*#/);
    expect(shipped.state.stats.bugsShipped).toBe(4);
  });

  it("prevents orphaned commits and reviewQueue items across multi-ticket PR sequences (B3)", () => {
    let state: GameState = {
      ...createInitialState(17),
      upgrades: {
        ...createInitialState(17).upgrades,
        tools: { auto_commit: 1, auto_merge: 1, auto_deploy: 1 },
      },
      events: {
        ...createInitialState(17).events,
        activeEvent: {
          kind: "golden_prompt",
          id: "gp-clean",
          phase: "active",
          remainingSec: seconds(120),
          durationSec: seconds(120),
          speedMultiplier: 5,
        },
      },
    };

    // Complete ticket #1 -> opens PR #1 and immediately advances to ticket #2
    state = step(state, { type: "Prompt" }).state;
    state = step(state, { type: "Tick", dt: seconds(1) }).state;
    state = step(state, { type: "AcceptHunk", hunkId: state.editor.hunks[0]?.id ?? "" }).state;
    expect(state.pipeline.pullRequests).toHaveLength(1);
    expect(state.sprint.activeTicketId).toBe("t-02-less-blue");
    expect(
      state.reviewQueue.every((item) => item.prId === state.pipeline.pullRequests[0]?.id),
    ).toBe(true);

    // Finish ticket #2 while PR #1 is still in flight -> PR #2 waits, extra Prompt/Commit reject cleanly
    const t2Req = state.sprint.hunksRequiredForTicket;
    for (let i = 0; i < t2Req; i += 1) {
      state = step(state, { type: "Prompt" }).state;
      state = step(state, { type: "Tick", dt: seconds(0.5) }).state;
      state = step(state, { type: "AcceptHunk", hunkId: state.editor.hunks[0]?.id ?? "" }).state;
    }
    expect(state.sprint.hunksCommittedInTicket).toBe(t2Req);
    expect(step(state, { type: "Prompt" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "Prompt",
      reason: "invalid_state",
    });
    expect(step(state, { type: "CommitHunks" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "CommitHunks",
      reason: "invalid_state",
    });

    // Clear queue & activeEvent -> waiting on PR slot registers as dead time accurately
    const waitingDead = {
      ...state,
      reviewQueue: [],
      events: { ...state.events, activeEvent: null },
    };
    expect(isDeadTime(waitingDead)).toBe(true);

    // Tick until PR #1 ships -> waiting ticket #2 automatically opens PR #2 and links its queue items
    for (let i = 0; i < 20; i += 1) {
      state = step(state, { type: "Tick", dt: seconds(1) }).state;
      if (state.stats.ticketsShipped >= 1) break;
    }
    expect(state.stats.ticketsShipped).toBe(1);
    expect(state.pipeline.pullRequests).toHaveLength(1);
    expect(state.pipeline.pullRequests[0]?.ticketId).toBe("t-02-less-blue");
    expect(state.reviewQueue.every((item) => item.prId !== null)).toBe(true);

    // Ship PR #2 -> reviewQueue becomes completely empty (zero orphaned items!)
    for (let i = 0; i < 25; i += 1) {
      state = step(state, { type: "Tick", dt: seconds(1) }).state;
      if (state.stats.ticketsShipped >= 2) break;
    }
    expect(state.stats.ticketsShipped).toBe(2);
    expect(state.reviewQueue).toHaveLength(0);
  });

  it("rejects invalid OpenPullRequest, ManualAdvancePr, and FixBouncedPr commands", () => {
    const base = createInitialState(6);
    expect(step(base, { type: "OpenPullRequest" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "OpenPullRequest",
      reason: "invalid_state",
    });
    const ready = {
      ...base,
      sprint: { ...base.sprint, hunksCommittedInTicket: hunkCount(1) },
      pipeline: { ...base.pipeline, pullRequests: [makePr()] },
    };
    expect(step(ready, { type: "OpenPullRequest" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "OpenPullRequest",
      reason: "already_active",
    });
    expect(step(ready, { type: "ManualAdvancePr", prId: "pr-1" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "ManualAdvancePr",
      reason: "invalid_stage",
    });
    expect(step(ready, { type: "FixBouncedPr", prId: "pr-1" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "FixBouncedPr",
      reason: "invalid_state",
    });
    const lowTok = {
      ...base,
      currencies: { ...base.currencies, tokens: tokens(0) },
      pipeline: {
        ...base.pipeline,
        pullRequests: [
          makePr({
            status: "bounced",
            bounce: { bugType: "stub", caughtBy: "ci", isFlaky: false },
          }),
        ],
      },
    };
    expect(step(lowTok, { type: "FixBouncedPr", prId: "pr-1" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "FixBouncedPr",
      reason: "insufficient_tokens",
    });
    expect(step(base, { type: "ManualAdvancePr", prId: "missing" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "ManualAdvancePr",
      reason: "not_found",
    });
    expect(step(base, { type: "FixBouncedPr", prId: "missing" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "FixBouncedPr",
      reason: "not_found",
    });
  });
});
