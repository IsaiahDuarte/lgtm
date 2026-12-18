import { describe, expect, it } from "vitest";
import type { EditorHunk, PullRequest } from "../domain-types";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { hunkCount, ratio, seconds } from "../units";
import { getActivePrStageSnapshot } from "./stage-selectors";

function makeHunk(
  id: string,
  status: EditorHunk["status"],
  reviewedByPlayer: boolean,
  withBug: boolean,
): EditorHunk {
  return {
    id,
    laneIndex: 0,
    ticketId: "t-03-loading-spinner",
    templateId: "ht-1",
    filePath: "src/components/Spinner.tsx",
    lines: [
      { lineNumber: 1, kind: "context", text: "export function Spinner() {" },
      { lineNumber: 2, kind: "add", text: "  return <div />;", fixedText: "  return <span />;" },
      { lineNumber: 3, kind: "context", text: "}" },
    ],
    status,
    streamProgress: status === "streaming" ? ratio(0.5) : ratio(1),
    bug: withBug
      ? { id: `bug-${id}`, bugType: "null_check", severity: "minor", lineIndex: 1, tell: "null" }
      : null,
    reviewedByPlayer,
    createdAtSec: seconds(0),
  };
}

function makePr(
  id: string,
  ticketId: string,
  stage: PullRequest["stage"],
  status: PullRequest["status"],
  withHiddenBug = false,
): PullRequest {
  return {
    id,
    ticketId,
    commitHashes: ["abc1234"],
    stage,
    stageDurationSec: seconds(10),
    stageRemainingSec: seconds(4),
    status,
    ciChecksPassed: 2,
    ciChecksTotal: 4,
    bugs: withHiddenBug
      ? [{ id: "hidden-bug", bugType: "off_by_one", severity: "minor", lineIndex: 0, tell: "<=" }]
      : [],
    reviewer: "priya",
    bounce: status === "bounced" ? { bugType: "off_by_one", caughtBy: "ci", isFlaky: false } : null,
  };
}

describe("Phase 3 ActivePrStageSnapshot, PrStageEntered, and ProductFeatureShipped", () => {
  it("tracks per-hunk blocks across commits without ever leaking hidden bugs on unreviewed hunks", () => {
    const base = createInitialState(71);
    const ticket3: GameState = {
      ...base,
      sprint: {
        ...base.sprint,
        activeTicketId: "t-03-loading-spinner",
        hunksRequiredForTicket: hunkCount(5),
        hunksCommittedInTicket: hunkCount(0),
      },
      editor: {
        ...base.editor,
        hunks: [
          makeHunk("h-bug-hidden", "accepted", false, true),
          makeHunk("h-clean-unrev", "accepted", false, false),
          makeHunk("h-reviewed", "accepted", true, false),
          makeHunk("h-fixed", "fixed", true, false),
          makeHunk("h-live", "pending", false, true),
        ],
        hunksAcceptedSinceLastCommit: hunkCount(4),
      },
    };

    const snap = getActivePrStageSnapshot(ticket3);
    expect(snap.ticketNumber).toBe(3);
    expect(snap.hunksTarget).toBe(5);
    expect(snap.hunksCompleted).toBe(4);
    expect(snap.blocks).toEqual([
      // Unreviewed buggy and unreviewed clean hunks render identically (zero hidden-bug leakage)
      { hunkId: "h-bug-hidden", state: "accepted_unreviewed" },
      { hunkId: "h-clean-unrev", state: "accepted_unreviewed" },
      { hunkId: "h-reviewed", state: "reviewed_clean" },
      { hunkId: "h-fixed", state: "bug_caught" },
      { hunkId: "h-live", state: "pending" },
    ]);

    // Accepting the 5th hunk and committing preserves all 5 blocks when ticket requires 10 hunks
    const tenHunkTicket: GameState = {
      ...ticket3,
      sprint: { ...ticket3.sprint, hunksRequiredForTicket: hunkCount(10) },
    };
    const accepted10 = step(tenHunkTicket, { type: "AcceptHunk", hunkId: "h-live" });
    const midCommit = step(accepted10.state, { type: "CommitHunks" });
    expect(midCommit.state.editor.pendingPrBlocks).toHaveLength(5);
    const midSnap = getActivePrStageSnapshot(midCommit.state);
    expect(midSnap.hunksCompleted).toBe(5);
    expect(midSnap.blocks.slice(0, 5).map((b) => b.state)).toEqual([
      "accepted_unreviewed",
      "accepted_unreviewed",
      "reviewed_clean",
      "bug_caught",
      "accepted_unreviewed",
    ]);
    expect(midSnap.blocks.slice(5).every((b) => b.state === "pending")).toBe(true);

    // Accepting the 5th hunk on a 5-hunk ticket opens the PR and emits PrStageEntered
    const accepted = step(ticket3, { type: "AcceptHunk", hunkId: "h-live" });
    const committed = step(accepted.state, { type: "CommitHunks" });
    expect(committed.events.some((e) => e.type === "PrOpened")).toBe(true);
    const openedStage = committed.state.pipeline.pullRequests[0]?.stage;
    expect(openedStage).toBeDefined();
    expect(
      committed.events.some(
        (e) => e.type === "PrStageEntered" && e.ticketNumber === 3 && e.stage === openedStage,
      ),
    ).toBe(true);
    // Once PR opens, pendingPrBlocks resets cleanly for the next ticket
    expect(committed.state.editor.pendingPrBlocks).toEqual([]);
  });

  it("prioritizes focusedPrId deterministically and never leaks hidden PR bugs on conveyor stubs", () => {
    const base = createInitialState(72);
    const prCiHidden = makePr("pr-1", "t-01-blue-button", "ci", "active", true);
    const prMergeWait = makePr("pr-2", "t-02-less-blue", "merge", "waiting_manual", false);
    const prBounced = makePr("pr-3", "t-03-loading-spinner", "ci", "bounced", true);

    const activeOnly: GameState = {
      ...base,
      pipeline: { ...base.pipeline, pullRequests: [prCiHidden] },
    };
    const snapActive = getActivePrStageSnapshot(activeOnly);
    expect(snapActive.focusedPrId).toBe("pr-1");
    expect(snapActive.conveyor[0]?.hasKnownIssue).toBe(false);
    expect(snapActive.conveyor[0]?.progress01).toBeCloseTo(0.6);

    const withWaiting: GameState = {
      ...base,
      pipeline: { ...base.pipeline, pullRequests: [prCiHidden, prMergeWait] },
    };
    expect(getActivePrStageSnapshot(withWaiting).focusedPrId).toBe("pr-2");

    const withBounced: GameState = {
      ...base,
      pipeline: { ...base.pipeline, pullRequests: [prCiHidden, prMergeWait, prBounced] },
    };
    const snapBounced = getActivePrStageSnapshot(withBounced);
    expect(snapBounced.focusedPrId).toBe("pr-3");
    expect(snapBounced.conveyor[2]?.hasKnownIssue).toBe(true);
  });

  it("emits PrStageEntered through every stage and ProductFeatureShipped when hitting Prod", () => {
    const base = createInitialState(73);
    const prCi = makePr("pr-flow", "t-01-blue-button", "ci", "active", false);
    let current: GameState = {
      ...base,
      upgrades: { ...base.upgrades, tools: { ci_pipeline: 1, auto_merge: 1, auto_deploy: 1 } },
      pipeline: { ...base.pipeline, pullRequests: [{ ...prCi, stageRemainingSec: seconds(0.1) }] },
    };

    const enteredStages: string[] = [];
    let shippedFeatureId: string | null = null;
    for (let i = 0; i < 60; i += 1) {
      const res = step(current, { type: "Tick", dt: seconds(0.5) });
      current = res.state;
      for (const ev of res.events) {
        if (ev.type === "PrStageEntered") enteredStages.push(ev.stage);
        if (ev.type === "ProductFeatureShipped") shippedFeatureId = ev.featureId;
      }
      if (current.pipeline.pullRequests.length === 0) break;
    }

    expect(enteredStages).toEqual(["review", "merge", "deploy", "prod"]);
    expect(shippedFeatureId).toBe("blue_button");

    const snap = getActivePrStageSnapshot(current);
    expect(snap.productFeatures).toEqual([
      { featureId: "blue_button", label: "Blue Button", ticketNumber: 1, act: 1 },
    ]);
  });
});
