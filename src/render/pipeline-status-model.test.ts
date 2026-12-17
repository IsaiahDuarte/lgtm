import { describe, expect, it } from "vitest";
import type { PullRequest, QueuedReviewItem } from "../core/domain-types";
import { createInitialState } from "../core/state";
import type { GameState, SprintState } from "../core/state";
import { hunkCount, seconds, tokens } from "../core/units";
import {
  MAX_SPRINT_SEGMENTS,
  buildSprintModel,
  canOpenPullRequest,
  describeQueueItem,
  isRateLimited,
  limitCountdownText,
  ticketHeading,
} from "./pipeline-status-model";

const TICKET = "t-01-blue-button";

function withSprint(patch: Partial<SprintState>): GameState {
  const state = createInitialState(1);
  return { ...state, sprint: { ...state.sprint, ...patch } };
}

function makePr(ticketId: string): PullRequest {
  return {
    id: "pr-7",
    ticketId,
    commitHashes: [],
    stage: "review",
    stageRemainingSec: seconds(5),
    stageDurationSec: seconds(10),
    status: "active",
    ciChecksPassed: 0,
    ciChecksTotal: 0,
    bugs: [],
    reviewer: "priya",
    bounce: null,
  };
}

describe("buildSprintModel", () => {
  it("shows the shipped tally when no ticket is active", () => {
    const model = buildSprintModel(
      withSprint({
        activeTicketId: null,
        hunksRequiredForTicket: hunkCount(0),
        shippedTicketIds: [TICKET],
      }).sprint,
    );
    expect(model.hasTicket).toBe(false);
    expect(model.etaText).toBe("1 ticket shipped");
    expect(model.segmentCount).toBe(0);
  });

  it("fills one segment per committed hunk and names the active ticket", () => {
    const sprint = withSprint({
      activeTicketId: TICKET,
      hunksCommittedInTicket: hunkCount(3),
      hunksRequiredForTicket: hunkCount(8),
    }).sprint;
    const model = buildSprintModel(sprint);
    expect(model.segmentCount).toBe(8);
    expect(model.segmentsOn).toBe(3);
    expect(model.countText).toBe("3/8");
    expect(model.etaText).toBe("#1 Make the button blue");
    expect(model.ariaLabel).toBe("Sprint progress: 3 of 8 hunks for #1 Make the button blue");
  });

  it("switches to a meter past the segment cap", () => {
    const sprint = withSprint({
      activeTicketId: TICKET,
      hunksCommittedInTicket: hunkCount(5),
      hunksRequiredForTicket: hunkCount(MAX_SPRINT_SEGMENTS + 8),
    }).sprint;
    const model = buildSprintModel(sprint);
    expect(model.useMeter).toBe(true);
    expect(model.segmentCount).toBe(0);
    expect(model.progress).toBeCloseTo(0.25);
  });
});

describe("canOpenPullRequest", () => {
  const ready = withSprint({
    activeTicketId: TICKET,
    hunksCommittedInTicket: hunkCount(2),
    hunksRequiredForTicket: hunkCount(2),
  });

  it("offers a PR once every hunk of the active ticket is committed", () => {
    expect(canOpenPullRequest(ready)).toBe(true);
  });

  it("hides once a PR exists for the ticket", () => {
    const state = { ...ready, pipeline: { ...ready.pipeline, pullRequests: [makePr(TICKET)] } };
    expect(canOpenPullRequest(state)).toBe(false);
  });

  it("waits while hunks are still missing", () => {
    expect(canOpenPullRequest(withSprint({ activeTicketId: TICKET }))).toBe(false);
  });
});

describe("rate limit", () => {
  it("is limited when tokens cannot pay for the active model", () => {
    const state = createInitialState(1);
    const broke = { ...state, currencies: { ...state.currencies, tokens: tokens(0.5) } };
    expect(isRateLimited(state)).toBe(false);
    expect(isRateLimited(broke)).toBe(true);
    expect(limitCountdownText(broke)).toBe("0:02");
    expect(limitCountdownText(state)).toBe("");
  });
});

describe("describeQueueItem", () => {
  const item: QueuedReviewItem = {
    id: "q-1",
    hunkId: "h-1",
    commitHash: "a3f9c1e",
    prId: "pr-7",
    ticketId: TICKET,
    lines: [
      { lineNumber: 1, kind: "add", text: "const a = 1;" },
      { lineNumber: 2, kind: "remove", text: "const a = 0;" },
      { lineNumber: 3, kind: "context", text: "" },
    ],
    bug: null,
    queuedAtSec: seconds(3),
  };

  it("summarises the commit, its ticket and where its PR is", () => {
    const model = describeQueueItem(item, [makePr(TICKET)]);
    expect(model.title).toBe("a3f9c1e +1 −1");
    expect(model.meta).toBe("#1 Make the button blue · PR #1 in review");
    expect(model.stage).toBe("review");
  });

  it("copes with a commit that is not in a PR yet", () => {
    const model = describeQueueItem({ ...item, prId: null }, []);
    expect(model.meta).toContain("not in a PR yet");
    expect(model.stage).toBeNull();
  });

  it("returns null headings for unknown tickets", () => {
    expect(ticketHeading("nope")).toBeNull();
  });
});
