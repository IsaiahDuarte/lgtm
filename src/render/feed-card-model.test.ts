import { describe, expect, it } from "vitest";
import { getStoryTicketsForAct } from "../core/content/catalog";
import type { EditorHunk, QueuedReviewItem } from "../core/domain-types";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { ratio, seconds } from "../core/units";
import { MAX_PENDING_CARDS, buildFeed } from "./feed-card-model";

const ticketId = getStoryTicketsForAct(1)[0]?.id ?? "t-01-fix-typo";

function makeHunk(id: string, patch: Partial<EditorHunk> = {}): EditorHunk {
  return {
    id,
    laneIndex: 0,
    ticketId,
    templateId: "unknown-template",
    filePath: "src/auth/sso.ts",
    lines: [{ lineNumber: 1, text: "const ok = true;", kind: "add" }],
    status: "pending",
    streamProgress: ratio(1),
    bug: null,
    reviewedByPlayer: false,
    createdAtSec: seconds(1),
    ...patch,
  };
}

function makeQueueItem(id: string, hunkId: string): QueuedReviewItem {
  return {
    id,
    hunkId,
    commitHash: "abc1234",
    prId: null,
    ticketId,
    lines: [],
    bug: null,
    queuedAtSec: seconds(1),
  };
}

describe("feed-card-model", () => {
  it("classifies streaming, pending, scanned, Bug-Sense hot, recently accepted and queued cards", () => {
    const base = createInitialState(1);
    const bug = {
      id: "bug-1",
      bugType: "off_by_one" as const,
      severity: "minor" as const,
      lineIndex: 0,
      tell: "uses <= instead of <",
    };
    const state: GameState = {
      ...base,
      upgrades: { ...base.upgrades, skills: { ...base.upgrades.skills, bug_sense: 1 } },
      reviewQueue: [makeQueueItem("q1", "old-hunk")],
      editor: {
        ...base.editor,
        hunks: [
          makeHunk("h-scan", { reviewedByPlayer: true }),
          makeHunk("h-hot", { bug }),
          makeHunk("h-stream", { status: "streaming" }),
          makeHunk("h-acc-recent", { status: "accepted" }),
          makeHunk("h-acc-old", { status: "accepted" }),
        ],
      },
    };
    const recent = new Map([["h-acc-recent", { dollars: 420, isCrit: true }]]);
    const feed = buildFeed(state, recent);

    expect(feed.cards.map((c) => [c.key, c.state])).toEqual([
      ["q:q1", "queued"],
      ["h:h-scan", "scanned"],
      ["h:h-hot", "hot"],
      ["h:h-stream", "streaming"],
      ["h:h-acc-recent", "accepted"],
    ]);
    expect(feed.cards.find((c) => c.key === "h:h-hot")?.hunkId).toBe("h-hot");
    expect(feed.cards.find((c) => c.key === "h:h-stream")?.hunkId).toBeNull();
    expect(feed.cards.find((c) => c.key === "h:h-acc-recent")).toMatchObject({
      isCrit: true,
      badge: "+$420",
    });
    expect(feed.pile).toBeNull();
  });

  it("never leaks Bug Sense hot state without bug_sense owned", () => {
    const base = createInitialState(1);
    const bug = {
      id: "bug-1",
      bugType: "off_by_one" as const,
      severity: "minor" as const,
      lineIndex: 0,
      tell: "uses <= instead of <",
    };
    const state: GameState = {
      ...base,
      editor: { ...base.editor, hunks: [makeHunk("h1", { bug })] },
    };
    expect(buildFeed(state).cards[0]?.state).toBe("pending");
  });

  it("collapses pending hunks beyond MAX_PENDING_CARDS into a pile-up row with YOLO sweep gating", () => {
    const base = createInitialState(1);
    const hunks = Array.from({ length: MAX_PENDING_CARDS + 3 }, (_, index) =>
      makeHunk(`h-${String(index)}`),
    );
    const noYolo: GameState = { ...base, editor: { ...base.editor, hunks } };
    const feedNoYolo = buildFeed(noYolo);
    expect(feedNoYolo.cards).toHaveLength(MAX_PENDING_CARDS);
    expect(feedNoYolo.pile).toEqual({
      count: 3,
      text: "+3 more queued",
      canSweep: false,
      sweepText: "Sweep 11 (YOLO)",
    });

    const withYolo: GameState = {
      ...noYolo,
      upgrades: { ...noYolo.upgrades, tools: { ...noYolo.upgrades.tools, yolo_mode_unlock: 1 } },
    };
    expect(buildFeed(withYolo).pile?.canSweep).toBe(true);
  });
});
