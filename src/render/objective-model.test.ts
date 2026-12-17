import { describe, expect, it } from "vitest";
import type { EditorHunk, HunkStatus, PullRequest } from "../core/domain-types";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { getStoryTicketsForAct } from "../core/content/catalog";
import { CORE_TUNING } from "../core/content/events";
import { hunkCount, ratio, seconds, tokens, xp } from "../core/units";
import {
  availableBossId,
  buildObjective,
  isTicketFullyPrompted,
  shipCue,
  stepIndex,
} from "./objective-model";

function hunk(status: HunkStatus): EditorHunk {
  const state = createInitialState(1);
  return {
    id: `h-${status}`,
    laneIndex: 0,
    ticketId: state.sprint.activeTicketId ?? "t",
    templateId: "x",
    filePath: "src/a.ts",
    lines: [{ kind: "add", text: "x", lineNumber: 1 }],
    status,
    streamProgress: ratio(1),
    bug: null,
    reviewedByPlayer: false,
    createdAtSec: seconds(0),
  };
}

function pr(patch: Partial<PullRequest>): PullRequest {
  return {
    id: "pr-8",
    ticketId: "t-x",
    commitHashes: [],
    stage: "merge",
    stageRemainingSec: seconds(0),
    stageDurationSec: seconds(1),
    status: "active",
    ciChecksPassed: 0,
    ciChecksTotal: 0,
    bugs: [],
    reviewer: "priya",
    bounce: null,
    ...patch,
  };
}

function withHunks(state: GameState, hunks: readonly EditorHunk[]): GameState {
  return { ...state, editor: { ...state.editor, hunks } };
}

describe("buildObjective", () => {
  const base = createInitialState(1);

  it("asks for a prompt at second 0", () => {
    const objective = buildObjective(base);
    expect(objective.step).toBe("prompt");
    expect(objective.focus).toBe("prompt");
    expect(objective.cue).toMatch(/Tap Prompt/);
    expect(objective.action).toBeNull();
  });

  it("explains LGTM vs Review on the first hunks, then shortens the cue", () => {
    const first = buildObjective(withHunks(base, [hunk("pending")]));
    expect(first.step).toBe("check");
    expect(first.cue).toMatch(/LGTM accepts it fast/);
    const seasoned = withHunks({ ...base, stats: { ...base.stats, hunksAccepted: 5 } }, [
      hunk("pending"),
    ]);
    expect(buildObjective(seasoned).cue).toBe("LGTM to accept, or Review to hunt for bugs.");
  });

  it("guides a review in progress", () => {
    expect(buildObjective(withHunks(base, [hunk("reviewing")])).focus).toBe("reviewing");
  });

  it("offers Commit once accepted work is ready", () => {
    const state = {
      ...base,
      editor: { ...base.editor, hunksAcceptedSinceLastCommit: hunkCount(1) },
    };
    const objective = buildObjective(state);
    expect(objective.step).toBe("commit");
    expect(objective.action?.command).toEqual({ type: "CommitHunks" });
  });

  it("offers Open PR when the ticket is fully committed", () => {
    const required = base.sprint.hunksRequiredForTicket;
    const state = { ...base, sprint: { ...base.sprint, hunksCommittedInTicket: required } };
    const objective = buildObjective(state);
    expect(objective.focus).toBe("open-pr");
    expect(objective.action?.command).toEqual({ type: "OpenPullRequest" });
    expect(objective.cue).toMatch(/ticket #1/);
  });

  it("surfaces a PR waiting for a manual tap when no hunk needs judging", () => {
    const state = {
      ...base,
      pipeline: { ...base.pipeline, pullRequests: [pr({ status: "waiting_manual" })] },
    };
    const objective = buildObjective(state);
    expect(objective.action?.label).toBe("Merge PR #8");
    expect(objective.action?.command).toEqual({ type: "ManualAdvancePr", prId: "pr-8" });
  });

  it("surfaces a bounced PR with a Fix action", () => {
    const bounce = { bugType: "off_by_one" as const, caughtBy: "ci" as const, isFlaky: false };
    const state = {
      ...base,
      pipeline: { ...base.pipeline, pullRequests: [pr({ status: "bounced", bounce })] },
    };
    expect(buildObjective(state).action?.command).toEqual({ type: "FixBouncedPr", prId: "pr-8" });
  });

  it("lets the active hunk win over a waiting PR", () => {
    const state = withHunks(
      { ...base, pipeline: { ...base.pipeline, pullRequests: [pr({ status: "waiting_manual" })] } },
      [hunk("pending")],
    );
    expect(buildObjective(state).step).toBe("check");
  });

  it("reports streaming and rate limits without an action", () => {
    expect(buildObjective(withHunks(base, [hunk("streaming")])).focus).toBe("streaming");
    const limited = { ...base, currencies: { ...base.currencies, tokens: tokens(0) } };
    expect(buildObjective(limited).focus).toBe("limited");
  });

  it("says a PR is shipping when the ticket is fully written", () => {
    const state = {
      ...base,
      sprint: { ...base.sprint, activeTicketId: null },
      pipeline: { ...base.pipeline, pullRequests: [pr({})] },
    };
    const shippingLast = buildObjective(state);
    expect(shippingLast.focus).toBe("shipping");
    expect(shippingLast.cue).toBe("PR #8 is shipping on its own.");
    const streamingWhileShipping = withHunks(
      { ...base, pipeline: { ...base.pipeline, pullRequests: [pr({})] } },
      [hunk("streaming")],
    );
    expect(buildObjective(streamingWhileShipping).focus).toBe("streaming");
    const done = { ...base, sprint: { ...base.sprint, activeTicketId: null } };
    expect(buildObjective(done).focus).toBe("done");
  });
});

describe("helpers", () => {
  it("detects a fully prompted ticket", () => {
    const base = createInitialState(1);
    expect(isTicketFullyPrompted(base)).toBe(false);
    expect(isTicketFullyPrompted(withHunks(base, [hunk("streaming")]))).toBe(
      base.sprint.hunksRequiredForTicket <= 1,
    );
  });

  it("orders the steps", () => {
    expect(stepIndex("prompt")).toBe(0);
    expect(stepIndex("ship")).toBe(3);
  });
});

describe("shipCue", () => {
  it("names users, income and escaped bugs", () => {
    const ticket = createInitialState(1).sprint.activeTicketId ?? "";
    expect(shipCue(ticket, 40, 0, 0.5)).toBe("Shipped #1! +40 users, now earning $30/min.");
    expect(shipCue("unknown", 1200, 2, 100)).toBe(
      "Shipped! +1.2K users, now earning $6K/min. 2 bugs slipped into prod.",
    );
  });
});

describe("Acts 2-3 guide actions", () => {
  const base = createInitialState(1);

  it("offers promotion only once Act 1 is shipped and the XP is in", () => {
    expect(buildObjective(base).focus).not.toBe("promote");
    const story = getStoryTicketsForAct(1).map((ticket) => ticket.id);
    const ready: GameState = {
      ...base,
      currencies: { ...base.currencies, xp: xp(CORE_TUNING.economy.act1PromotionXpRequired) },
      sprint: { ...base.sprint, shippedTicketIds: story },
    };
    const objective = buildObjective(ready);
    expect(objective.focus).toBe("promote");
    expect(objective.action?.label).toBe("Get promoted to Act 2");
    expect(objective.action?.command).toEqual({ type: "AdvanceToAct2" });
  });

  it("offers a boss once its trigger ticket is reached, never while busy", () => {
    expect(availableBossId(base)).toBeNull();
    const reached: GameState = {
      ...base,
      sprint: { ...base.sprint, activeTicketId: "t-20-q4-demo-polish" },
    };
    const bossId = availableBossId(reached);
    expect(bossId).toBe("act1_quarter_end_demo");
    const objective = buildObjective(reached);
    expect(objective.focus).toBe("boss");
    expect(objective.action?.command).toEqual({ type: "StartBoss", bossId });
    expect(availableBossId({ ...reached, bossRetryCooldownSec: seconds(5) })).toBeNull();
  });
});
