import { describe, expect, it } from "vitest";
import type { EditorHunk } from "../domain-types";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { ratio, seconds } from "../units";
import { enqueueEscalation, resolveEscalation, setPlaybookRouting } from "./routing-escalations";

function makeAct3StateWithHunk(withBug: boolean): GameState {
  const base = createInitialState(301);
  const hunk: EditorHunk = {
    id: "h-esc-1",
    laneIndex: 0,
    ticketId: "t3-01-landing-page",
    templateId: "ht-1",
    filePath: "src/server/auth/session.ts",
    lines: [
      {
        lineNumber: 1,
        kind: "add",
        text: withBug ? "const key = 'sk_live_123';" : "const key = process.env.API_KEY;",
        ...(withBug
          ? { fixedText: "const key = process.env.API_KEY;", fixedKind: "add" as const }
          : {}),
      },
    ],
    status: "pending",
    streamProgress: ratio(1),
    bug: withBug
      ? {
          id: "bug-esc-1",
          bugType: "hardcoded_secret",
          severity: "critical",
          lineIndex: 0,
          tell: "Hardcoded secret",
        }
      : null,
    reviewedByPlayer: false,
    createdAtSec: seconds(10),
    riskTag: "risky",
  };
  return {
    ...base,
    clock: { ...base.clock, act: 3, careerLevel: "senior", elapsedSec: seconds(100) },
    editor: { ...base.editor, hunks: [hunk] },
  };
}

describe("V9 Routing Playbooks and Escalation Queue", () => {
  it("gates SetPlaybookRouting to Act 3 and persists per-risk-class routing", () => {
    const act1 = createInitialState(300);
    expect(setPlaybookRouting(act1, "risky", "ship_it").events[0]?.type).toBe("CommandRejected");

    const act3 = makeAct3StateWithHunk(false);
    const updated = setPlaybookRouting(act3, "risky", "two_key");
    expect(updated.state.v9.org.routing.risky).toBe("two_key");
    expect(updated.events).toEqual([
      { type: "PlaybookRoutingUpdated", riskClass: "risky", playbook: "two_key" },
    ]);
  });

  it("queues escalations with informative payloads and resolves approve, block, and send_back", () => {
    const state = makeAct3StateWithHunk(true);
    const queued = enqueueEscalation(
      state,
      {
        reason: "gatekeeper_risky",
        ticketId: "t3-01-landing-page",
        hunkId: "h-esc-1",
        filePath: "src/server/auth/session.ts",
        agentTier: "heavy",
        confidencePct: 62,
        suspectedBugType: "hardcoded_secret",
        summary: "Mainframe flagged potential credential in auth/session.ts (62% confidence)",
        playbook: "gatekeeper",
      },
      true,
    );
    expect(queued.state.v9.org.escalations).toHaveLength(1);
    const escId = queued.state.v9.org.escalations[0]?.id ?? "";

    // Decision 1: block catches and fixes the hidden bug
    const blocked = resolveEscalation(queued.state, escId, "block");
    expect(blocked.state.v9.org.escalations).toHaveLength(0);
    expect(blocked.state.v9.org.escalationsResolved).toBe(1);
    expect(blocked.state.editor.hunks[0]?.status).toBe("fixed");
    expect(blocked.state.editor.hunks[0]?.bug).toBeNull();
    expect(blocked.events.some((e) => e.type === "EscalationResolved" && e.bugCaught)).toBe(true);

    // Decision 2: send_back removes buggy hunk for re-generation with coaching XP
    const sentBack = resolveEscalation(queued.state, escId, "send_back");
    expect(sentBack.state.editor.hunks).toHaveLength(0);
    expect(
      sentBack.events.some((e) => e.type === "EscalationResolved" && e.decision === "send_back"),
    ).toBe(true);

    // Decision 3: approve accepts the hunk as-is (bug slips through)
    const approved = resolveEscalation(queued.state, escId, "approve");
    expect(approved.state.editor.hunks[0]?.status).toBe("accepted");
    expect(approved.state.editor.hunks[0]?.bug?.bugType).toBe("hardcoded_secret");
    expect(
      approved.events.some((e) => e.type === "EscalationResolved" && e.decision === "approve"),
    ).toBe(true);
  });

  it("handles clean block, missing-hunk resolutions, duplicate/cap/spacing guards, and no-op routing", () => {
    const cleanState = makeAct3StateWithHunk(false);
    const sameRouting = setPlaybookRouting(cleanState, "risky", cleanState.v9.org.routing.risky);
    expect(sameRouting.events).toEqual([]);

    const queued = enqueueEscalation(
      cleanState,
      {
        reason: "low_confidence",
        ticketId: "t3-01-landing-page",
        hunkId: "h-esc-1",
        filePath: "src/server/auth/session.ts",
        agentTier: "fast",
        confidencePct: 48,
        suspectedBugType: null,
        summary: "Low confidence",
        playbook: "two_key",
      },
      true,
    );
    // Duplicate hunkId is ignored, and spacing blocks immediate second escalation
    const dup = enqueueEscalation(
      queued.state,
      {
        reason: "low_confidence",
        ticketId: "t3-01-landing-page",
        hunkId: "h-esc-1",
        filePath: "src/server/auth/session.ts",
        agentTier: "fast",
        confidencePct: 48,
        suspectedBugType: null,
        summary: "Dup",
        playbook: "two_key",
      },
      true,
    );
    expect(dup.events).toEqual([]);
    const tooSoon = enqueueEscalation(queued.state, {
      reason: "merge_conflict",
      ticketId: "t3-01-landing-page",
      hunkId: null,
      filePath: "src/other.ts",
      agentTier: "fast",
      confidencePct: 50,
      suspectedBugType: "null_check",
      summary: "Too soon",
      playbook: "fan_out",
    });
    expect(tooSoon.events).toEqual([]);

    // Clean block awards small XP without bugCaught
    const escId = queued.state.v9.org.escalations[0]?.id ?? "";
    const cleanBlocked = resolveEscalation(queued.state, escId, "block");
    expect(cleanBlocked.events.some((e) => e.type === "EscalationResolved" && !e.bugCaught)).toBe(
      true,
    );
    expect(resolveEscalation(cleanState, "missing-id", "approve").events[0]?.type).toBe(
      "CommandRejected",
    );

    // Missing hunk resolution handles approve & block
    const noHunkState = enqueueEscalation(
      cleanState,
      {
        reason: "critical_incident",
        ticketId: "t3-01-landing-page",
        hunkId: null,
        filePath: "src/server/auth/session.ts",
        agentTier: "heavy",
        confidencePct: 40,
        suspectedBugType: "hardcoded_secret",
        summary: "No hunk",
        playbook: "gatekeeper",
      },
      true,
    ).state;
    const noHunkId = noHunkState.v9.org.escalations[0]?.id ?? "";
    expect(
      resolveEscalation(noHunkState, noHunkId, "block").events.some(
        (e) => e.type === "EscalationResolved" && e.bugCaught,
      ),
    ).toBe(true);
    expect(
      resolveEscalation(noHunkState, noHunkId, "approve").events.some(
        (e) => e.type === "EscalationResolved" && !e.bugCaught,
      ),
    ).toBe(true);
  });
});
