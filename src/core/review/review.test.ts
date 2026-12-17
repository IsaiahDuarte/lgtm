import { describe, expect, it } from "vitest";
import { CORE_TUNING } from "../content/events";
import type { EditorHunk, PullRequest, QueuedReviewItem } from "../domain-types";
import { createInitialState } from "../state";
import { step } from "../step";
import { ratio, seconds } from "../units";

function makePendingHunk(withBug: boolean): EditorHunk {
  return {
    id: "hunk-test",
    laneIndex: 0,
    ticketId: "t-01-blue-button",
    templateId: "ht-act1-claim-lookup",
    filePath: "src/api/claims/claim-handler.ts",
    lines: [
      { lineNumber: 1, kind: "context", text: "export async function submitClaim(id: string) {" },
      {
        lineNumber: 2,
        kind: "add",
        text: withBug ? "  return record.status;" : "  return record?.status ?? null;",
        ...(withBug
          ? { fixedText: "  return record?.status ?? null;", fixedKind: "add" as const }
          : {}),
      },
      { lineNumber: 3, kind: "context", text: "}" },
    ],
    status: "pending",
    streamProgress: ratio(1),
    bug: withBug
      ? {
          id: "bug-1",
          bugType: "null_check",
          severity: "minor",
          lineIndex: 1,
          tell: "Null dereference",
        }
      : null,
    reviewedByPlayer: false,
    createdAtSec: seconds(0),
  };
}

describe("review, Eagle Eye, skim, and free reviewQueue", () => {
  it("supports StartReviewHunk, wrong-tap penalty, and Eagle Eye fix with XP", () => {
    const base = createInitialState(10);
    const withHunk = { ...base, editor: { ...base.editor, hunks: [makePendingHunk(true)] } };

    const started = step(withHunk, { type: "StartReviewHunk", hunkId: "hunk-test" });
    expect(started.events).toEqual([{ type: "ReviewStarted", hunkId: "hunk-test" }]);
    expect(started.state.editor.hunks[0]?.status).toBe("reviewing");

    const wrong = step(started.state, { type: "ReviewTapLine", hunkId: "hunk-test", lineIndex: 0 });
    expect(wrong.events).toEqual([{ type: "ReviewLineMiss", hunkId: "hunk-test", lineIndex: 0 }]);
    expect(wrong.state.editor.hunks[0]?.status).toBe("reviewing");
    expect(wrong.state.editor.hunks[0]?.reviewPenaltySec).toBeGreaterThan(0);

    const caught = step(wrong.state, { type: "ReviewTapLine", hunkId: "hunk-test", lineIndex: 1 });
    expect(caught.events.some((e) => e.type === "BugCaught" && e.source === "review")).toBe(true);
    const min = CORE_TUNING.economy.hunkAcceptMinDollars;
    expect(caught.events.some((e) => e.type === "HunkAccepted" && e.bountyDollars === min)).toBe(
      true,
    );
    expect(caught.state.currencies.dollars).toBe(min + 12);
    expect(caught.state.editor.hunks[0]?.status).toBe("fixed");
    expect(caught.state.editor.hunks[0]?.bug).toBeNull();
    expect(caught.state.editor.hunks[0]?.lines[1]?.text).toBe("  return record?.status ?? null;");
    expect(caught.state.currencies.xp).toBeGreaterThan(0);
    expect(caught.state.stats.bugsCaughtByReview).toBe(1);
  });

  it("handles ReviewMarkClean for both clean and missed-bug hunks", () => {
    const base = createInitialState(11);
    const rev = (bug: boolean) => ({
      ...base,
      editor: {
        ...base.editor,
        hunks: [{ ...makePendingHunk(bug), status: "reviewing" as const }],
      },
    });
    const cleanRes = step(rev(false), { type: "ReviewMarkClean", hunkId: "hunk-test" });
    expect(cleanRes.events.some((e) => e.type === "ReviewCompletedClean")).toBe(true);
    expect(cleanRes.state.currencies.xp).toBeGreaterThan(0);
    expect(cleanRes.state.currencies.dollars).toBe(CORE_TUNING.economy.hunkAcceptMinDollars);

    const missedRes = step(rev(true), { type: "ReviewMarkClean", hunkId: "hunk-test" });
    expect(missedRes.events.some((e) => e.type === "ReviewCompletedClean")).toBe(false);
    expect(missedRes.events.some((e) => e.type === "HunkAccepted" && e.hadBug)).toBe(true);
    expect(missedRes.state.editor.hunks[0]?.bug).not.toBeNull();
  });

  it("runs SkimHunk against skim accuracy on both clean and buggy hunks", () => {
    const base = createInitialState(12);
    const cleanState = { ...base, editor: { ...base.editor, hunks: [makePendingHunk(false)] } };
    const cleanSkim = step(cleanState, { type: "SkimHunk", hunkId: "hunk-test" });
    expect(cleanSkim.events.some((e) => e.type === "ReviewCompletedClean")).toBe(true);
    expect(cleanSkim.state.currencies.dollars).toBe(CORE_TUNING.economy.hunkAcceptMinDollars);

    let sawCatch = false;
    let sawMiss = false;
    for (let seed = 1; seed <= 30; seed += 1) {
      const s = createInitialState(seed);
      const buggy = { ...s, editor: { ...s.editor, hunks: [makePendingHunk(true)] } };
      const res = step(buggy, { type: "SkimHunk", hunkId: "hunk-test" });
      if (res.events.some((e) => e.type === "BugCaught" && e.source === "skim")) sawCatch = true;
      if (res.events.some((e) => e.type === "HunkAccepted" && e.hadBug)) sawMiss = true;
    }
    expect(sawCatch).toBe(true);
    expect(sawMiss).toBe(true);
  });

  it("removes bugs from in-flight PRs during free ReviewQueuedHunk", () => {
    const base = createInitialState(13);
    const hunk = makePendingHunk(true);
    const bug = hunk.bug;
    expect(bug).not.toBeNull();
    if (bug === null) return;

    const queuedItem: QueuedReviewItem = {
      id: "q-1",
      hunkId: hunk.id,
      commitHash: "abc1234",
      prId: "pr-1",
      ticketId: hunk.ticketId,
      lines: hunk.lines,
      bug,
      queuedAtSec: seconds(1),
    };
    const pr: PullRequest = {
      id: "pr-1",
      ticketId: hunk.ticketId,
      commitHashes: ["abc1234"],
      stage: "review",
      stageDurationSec: seconds(6),
      stageRemainingSec: seconds(3),
      status: "active",
      ciChecksPassed: 4,
      ciChecksTotal: 4,
      bugs: [bug],
      reviewer: "priya",
      bounce: null,
    };
    const withQueue = {
      ...base,
      reviewQueue: [queuedItem],
      pipeline: { ...base.pipeline, pullRequests: [pr] },
    };

    // Wrong tap on a queued item consumes it (prevents free brute-force tapping)
    const wrong = step(withQueue, { type: "ReviewQueuedHunk", itemId: "q-1", lineIndex: 0 });
    expect(wrong.events).toEqual([]);
    expect(wrong.state.reviewQueue).toHaveLength(0);
    expect(wrong.state.pipeline.pullRequests[0]?.bugs).toHaveLength(1);

    // Correct tap on a bug already removed from PR consumes item without awarding duplicate XP
    const alreadyFixed = {
      ...withQueue,
      pipeline: { ...withQueue.pipeline, pullRequests: [{ ...pr, bugs: [] }] },
    };
    const staleTap = step(alreadyFixed, { type: "ReviewQueuedHunk", itemId: "q-1", lineIndex: 1 });
    expect(staleTap.events).toEqual([]);
    expect(staleTap.state.reviewQueue).toHaveLength(0);
    expect(staleTap.state.currencies.xp).toBe(0);

    const caught = step(withQueue, { type: "ReviewQueuedHunk", itemId: "q-1", lineIndex: 1 });
    expect(caught.events.some((e) => e.type === "BugCaught" && e.source === "queue")).toBe(true);
    expect(caught.state.reviewQueue).toHaveLength(0);
    expect(caught.state.pipeline.pullRequests[0]?.bugs).toHaveLength(0);
    expect(caught.state.currencies.tokens).toBe(withQueue.currencies.tokens);

    // Mark clean on clean queued item
    const cleanQueue = { ...base, reviewQueue: [{ ...queuedItem, id: "q-2", bug: null }] };
    const cleanDone = step(cleanQueue, {
      type: "ReviewQueuedHunk",
      itemId: "q-2",
      lineIndex: null,
    });
    expect(cleanDone.events.some((e) => e.type === "ReviewCompletedClean")).toBe(true);
    expect(cleanDone.state.reviewQueue).toHaveLength(0);
  });

  it("allows direct ReviewTapLine on pending hunks for Eagle Eye catch and ReviewLineMiss feedback", () => {
    const base = createInitialState(15);
    const pendingWithStreak = {
      ...base,
      stats: { ...base.stats, eagleEyeStreak: 2 },
      editor: { ...base.editor, hunks: [makePendingHunk(true)] },
    };

    const cleanTap = step(pendingWithStreak, {
      type: "ReviewTapLine",
      hunkId: "hunk-test",
      lineIndex: 0,
    });
    expect(cleanTap.events).toEqual([
      { type: "ReviewLineMiss", hunkId: "hunk-test", lineIndex: 0 },
    ]);
    expect(cleanTap.state.editor.hunks[0]?.status).toBe("pending");
    expect(cleanTap.state.editor.hunks[0]?.reviewPenaltySec).toBe(
      CORE_TUNING.review.wrongTapPenaltySec,
    );
    expect(cleanTap.state.stats.eagleEyeStreak).toBe(0);

    const directCatch = step(cleanTap.state, {
      type: "ReviewTapLine",
      hunkId: "hunk-test",
      lineIndex: 1,
    });
    expect(directCatch.events.some((e) => e.type === "BugCaught" && e.source === "review")).toBe(
      true,
    );
    expect(directCatch.events.some((e) => e.type === "HunkAccepted" && !e.viaLgtm)).toBe(true);
    expect(directCatch.state.editor.hunks[0]?.status).toBe("fixed");
    expect(directCatch.state.editor.hunks[0]?.bug).toBeNull();
    expect(directCatch.state.editor.hunks[0]?.lines[1]?.text).toBe(
      "  return record?.status ?? null;",
    );
    expect(directCatch.state.currencies.xp).toBeGreaterThan(0);
    expect(directCatch.state.stats.bugsCaughtByReview).toBe(1);
    expect(directCatch.state.stats.eagleEyeStreak).toBe(1);
  });

  it("rejects invalid review commands cleanly", () => {
    const base = createInitialState(14);
    const rej = (commandType: string, reason: string) => ({
      type: "CommandRejected",
      commandType,
      reason,
    });
    const notFoundCmds = [
      { type: "StartReviewHunk", hunkId: "nope" },
      { type: "ReviewTapLine", hunkId: "nope", lineIndex: 0 },
      { type: "ReviewMarkClean", hunkId: "nope" },
      { type: "SkimHunk", hunkId: "nope" },
      { type: "ReviewQueuedHunk", itemId: "nope", lineIndex: null },
    ] as const;
    for (const cmd of notFoundCmds) {
      expect(step(base, cmd).events[0]).toEqual(rej(cmd.type, "not_found"));
    }

    const withStatus = (status: EditorHunk["status"]) => ({
      ...base,
      editor: { ...base.editor, hunks: [{ ...makePendingHunk(true), status }] },
    });
    expect(
      step(withStatus("streaming"), { type: "StartReviewHunk", hunkId: "hunk-test" }).events[0],
    ).toEqual(rej("StartReviewHunk", "invalid_stage"));
    expect(
      step(withStatus("streaming"), { type: "SkimHunk", hunkId: "hunk-test" }).events[0],
    ).toEqual(rej("SkimHunk", "invalid_stage"));
    for (const badStatus of ["streaming", "accepted", "fixed"] as const) {
      expect(
        step(withStatus(badStatus), { type: "ReviewTapLine", hunkId: "hunk-test", lineIndex: 0 })
          .events[0],
      ).toEqual(rej("ReviewTapLine", "invalid_stage"));
    }
    expect(
      step(withStatus("pending"), { type: "ReviewMarkClean", hunkId: "hunk-test" }).events[0],
    ).toEqual(rej("ReviewMarkClean", "invalid_stage"));
    expect(
      step(withStatus("reviewing"), { type: "ReviewTapLine", hunkId: "hunk-test", lineIndex: 99 })
        .events[0],
    ).toEqual(rej("ReviewTapLine", "invalid_state"));

    const hunk = makePendingHunk(true);
    const bug = hunk.bug;
    if (bug === null) return;
    const qItem: QueuedReviewItem = {
      id: "q-ed",
      hunkId: hunk.id,
      commitHash: "",
      prId: null,
      ticketId: hunk.ticketId,
      lines: hunk.lines,
      bug,
      queuedAtSec: seconds(0),
    };
    const withEdQueue = {
      ...base,
      editor: { ...base.editor, hunks: [hunk], pendingPrBugs: [bug] },
      reviewQueue: [qItem],
    };
    expect(
      step(withEdQueue, { type: "ReviewQueuedHunk", itemId: "q-ed", lineIndex: 99 }).events[0],
    ).toEqual(rej("ReviewQueuedHunk", "invalid_state"));
    const clearedEd = step(withEdQueue, { type: "ReviewQueuedHunk", itemId: "q-ed", lineIndex: 1 });
    expect(clearedEd.state.editor.hunks[0]?.bug).toBeNull();
    expect(clearedEd.state.editor.pendingPrBugs).toHaveLength(0);

    const missedQueue = step(withEdQueue, {
      type: "ReviewQueuedHunk",
      itemId: "q-ed",
      lineIndex: null,
    });
    expect(missedQueue.events).toEqual([]);
    expect(missedQueue.state.reviewQueue).toHaveLength(0);
  });
});
