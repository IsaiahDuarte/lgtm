import { describe, expect, it } from "vitest";
import { CORE_TUNING } from "../content/events";
import { hunkAcceptBountyDollars } from "../formulas";
import { ACT1_MODELS } from "../content/models";
import { ACT1_TICKETS } from "../content/tickets";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { hunkCount, ratio, seconds, tokens } from "../units";
import { computeCommitMessage } from "./commit";

describe("editor prompt, streaming, accept, and commit loop", () => {
  it("prompts, streams to pending, LGTMs into reviewQueue, commits, and advances ticket on PR open", () => {
    const initial = createInitialState(42);
    const firstTicketId = initial.sprint.activeTicketId;
    const prompted = step(initial, { type: "Prompt" });
    expect(prompted.events.some((e) => e.type === "HunkStreamed")).toBe(true);
    expect(prompted.state.currencies.tokens).toBe(
      initial.currencies.tokens - ACT1_MODELS[0].tokenCost,
    );

    const hunk = prompted.state.editor.hunks[0];
    expect(hunk?.status).toBe("streaming");
    expect(hunk?.lines.length).toBeGreaterThanOrEqual(4);
    expect(hunk?.filePath.length).toBeGreaterThan(0);
    expect(hunk?.filePath).not.toContain("{{");

    expect(step(prompted.state, { type: "Prompt" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "Prompt",
      reason: "invalid_state",
    });

    const half = step(prompted.state, { type: "Tick", dt: seconds(0.5) });
    expect(half.state.editor.hunks[0]?.status).toBe("streaming");
    const done = step(half.state, { type: "Tick", dt: seconds(2) });
    expect(done.state.editor.hunks[0]?.status).toBe("pending");

    const hunkId = done.state.editor.hunks[0]?.id ?? "";
    const accepted = step(done.state, { type: "AcceptHunk", hunkId });
    const acceptEv = accepted.events.find((e) => e.type === "HunkAccepted");
    expect(acceptEv?.type).toBe("HunkAccepted");
    if (acceptEv?.type === "HunkAccepted") {
      expect(acceptEv.viaLgtm).toBe(true);
      expect(acceptEv.bountyDollars).toBe(hunkAcceptBountyDollars(done.state, true));
      expect(accepted.state.currencies.dollars).toBe(
        done.state.currencies.dollars + acceptEv.bountyDollars,
      );
    }
    expect(accepted.state.reviewQueue).toHaveLength(1);

    const committed = step(accepted.state, { type: "CommitHunks" });
    expect(committed.events.some((e) => e.type === "CommitLanded")).toBe(true);
    expect(committed.events.some((e) => e.type === "PrOpened")).toBe(true);
    expect(committed.state.pipeline.pullRequests).toHaveLength(1);
    expect(committed.state.reviewQueue[0]?.prId).toBe(committed.state.pipeline.pullRequests[0]?.id);
    expect(committed.state.sprint.activeTicketId).not.toBe(firstTicketId);
    expect(committed.state.sprint.hunksCommittedInTicket).toBe(0);
  });

  it("rejects Prompt on insufficient tokens and triggers auto-commit when auto_commit is owned", () => {
    const emptyTokens = {
      ...createInitialState(7),
      currencies: { ...createInitialState(7).currencies, tokens: tokens(0) },
    };
    const rejected = step(emptyTokens, { type: "Prompt" });
    expect(rejected.state).toBe(emptyTokens);
    expect(rejected.events).toEqual([
      { type: "CommandRejected", commandType: "Prompt", reason: "insufficient_tokens" },
    ]);

    const withAutoCommit = {
      ...createInitialState(9),
      upgrades: { ...createInitialState(9).upgrades, tools: { auto_commit: 1 } },
    };
    const p = step(withAutoCommit, { type: "Prompt" });
    const t = step(p.state, { type: "Tick", dt: seconds(2) });
    const hunkId = t.state.editor.hunks[0]?.id ?? "";
    const acc = step(t.state, { type: "AcceptHunk", hunkId });
    expect(acc.events.some((e) => e.type === "CommitLanded")).toBe(true);
    expect(acc.events.some((e) => e.type === "PrOpened")).toBe(true);
  });

  it("degrades commit messages with lazyCommitRules when review ratio drops", () => {
    const base = createInitialState(1);
    const ticket = ACT1_TICKETS[0];
    expect(computeCommitMessage(base, ticket)).toBe(
      `${ticket.commitPrefix}: ${ticket.commitSubject}`,
    );
    expect(
      computeCommitMessage(
        { ...base, stats: { ...base.stats, hunksAccepted: 20, hunksReviewed: 0 } },
        ticket,
      ),
    ).toBe("pls");
    expect(
      computeCommitMessage(
        { ...base, stats: { ...base.stats, hunksAccepted: 20, hunksReviewed: 2 } },
        ticket,
      ),
    ).toBe("asdf");
    expect(
      computeCommitMessage(
        { ...base, stats: { ...base.stats, hunksAccepted: 20, hunksReviewed: 8 } },
        ticket,
      ),
    ).toBe("fix");
  });

  it("rejects invalid AcceptHunk and CommitHunks states cleanly", () => {
    const base = createInitialState(12);
    expect(step(base, { type: "AcceptHunk", hunkId: "missing" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "AcceptHunk",
      reason: "not_found",
    });
    expect(step(base, { type: "CommitHunks" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "CommitHunks",
      reason: "invalid_state",
    });

    const streaming = step(base, { type: "Prompt" }).state;
    const streamId = streaming.editor.hunks[0]?.id ?? "";
    expect(step(streaming, { type: "AcceptHunk", hunkId: streamId }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "AcceptHunk",
      reason: "invalid_stage",
    });
  });

  it("respects rate-limit Squawk chatter cooldown, Flow meter freeze on commit, and 5-hunk batching", () => {
    let state: GameState = {
      ...createInitialState(50),
      sprint: { ...createInitialState(50).sprint, hunksRequiredForTicket: hunkCount(6) },
      currencies: { ...createInitialState(50).currencies, tokens: ACT1_MODELS[0].tokenCost },
      reviewQueue: [
        {
          id: "q-1",
          hunkId: "h-0",
          commitHash: "",
          prId: null,
          ticketId: ACT1_TICKETS[0].id,
          lines: [],
          bug: null,
          queuedAtSec: seconds(0),
        },
      ],
    };
    const firstExhaust = step(state, { type: "Prompt" });
    expect(firstExhaust.state.squawk.lastRateLimitChatterAtSec).toBe(0);
    expect(firstExhaust.events.some((e) => e.type === "SquawkMessagePosted")).toBe(true);

    state = {
      ...firstExhaust.state,
      currencies: { ...firstExhaust.state.currencies, tokens: ACT1_MODELS[0].tokenCost },
    };
    const secondExhaust = step(state, { type: "Prompt" });
    expect(secondExhaust.events.some((e) => e.type === "SquawkMessagePosted")).toBe(false);

    // Committing during active Flow State preserves meter, and auto_commit waits until threshold
    const inFlow = {
      ...createInitialState(88),
      flow: { meter: ratio(0.5), activeRemainingSec: seconds(6), durationSec: seconds(12) },
      upgrades: { ...createInitialState(88).upgrades, tools: { auto_commit: 1 } },
      sprint: { ...createInitialState(88).sprint, hunksRequiredForTicket: hunkCount(3) },
    };
    const p1 = step(inFlow, { type: "Prompt" });
    const t1 = step(p1.state, { type: "Tick", dt: seconds(1) });
    const a1 = step(t1.state, { type: "AcceptHunk", hunkId: t1.state.editor.hunks[0]?.id ?? "" });
    expect(a1.events.some((e) => e.type === "CommitLanded")).toBe(false);

    let batchState: GameState = {
      ...createInitialState(33),
      sprint: { ...createInitialState(33).sprint, hunksRequiredForTicket: hunkCount(60) },
      flow: { meter: ratio(0.4), activeRemainingSec: seconds(6), durationSec: seconds(12) },
      events: {
        ...createInitialState(33).events,
        activeEvent: {
          kind: "golden_prompt",
          id: "gp-1",
          phase: "active",
          remainingSec: seconds(10),
          durationSec: seconds(10),
          speedMultiplier: 5,
        },
      },
    };
    for (let i = 0; i < CORE_TUNING.commit.hunksPerCommit; i += 1) {
      batchState = step(batchState, { type: "Prompt" }).state;
    }
    expect(batchState.editor.hunks.every((h) => h.bug === null)).toBe(true);
    batchState = step(batchState, { type: "Tick", dt: seconds(1.2) }).state;
    for (const h of batchState.editor.hunks) {
      if (h.status === "pending") {
        batchState = step(batchState, { type: "AcceptHunk", hunkId: h.id }).state;
      }
    }
    const committed = step(batchState, { type: "CommitHunks" });
    expect(committed.state.sprint.hunksCommittedInTicket).toBeGreaterThanOrEqual(5);
    expect(committed.state.flow.meter).toBe(0.4);
  });
});
