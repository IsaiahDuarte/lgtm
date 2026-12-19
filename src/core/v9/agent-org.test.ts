import { describe, expect, it } from "vitest";
import type { EditorHunk } from "../domain-types";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { ratio, seconds } from "../units";
import {
  assignRoleSeat,
  computeOrgTokenBudgetSplit,
  effectiveReviewerSeatCatchRate,
  syncOrgSeatsForAct,
} from "./agent-org";
import { stampForemanHandoffOnHunks, tickFixerSeatIncident } from "./org-handoff";
import { tickEra3OrgReview } from "./org-review";

function makePendingHunk(
  id: string,
  withBug: boolean,
  riskTag: "boilerplate" | "logic" | "risky" = "logic",
): EditorHunk {
  return {
    id,
    laneIndex: 0,
    ticketId: "t3-01-landing-page",
    templateId: "ht-1",
    filePath: riskTag === "risky" ? "src/auth/token.ts" : "src/api/plants.ts",
    lines: [
      {
        lineNumber: 1,
        kind: "add",
        text: withBug ? "return user.name;" : "return user?.name ?? '';",
        ...(withBug ? { fixedText: "return user?.name ?? '';", fixedKind: "add" as const } : {}),
      },
    ],
    status: "pending",
    streamProgress: ratio(1),
    bug: withBug
      ? { id: `bug-${id}`, bugType: "null_check", severity: "minor", lineIndex: 0, tell: "Null" }
      : null,
    reviewedByPlayer: false,
    createdAtSec: seconds(10),
    riskTag,
  };
}

describe("V9 Agent Org: Era 2 Foreman handoff, Era 3 Role Seats, fallible review, and Fixer seat", () => {
  it("fills Era 2 Foreman seats from owned Teraflop tiers and stamps handoff metadata on hunks", () => {
    const base = createInitialState(401);
    const act2: GameState = {
      ...base,
      clock: { ...base.clock, act: 2, careerLevel: "mid" },
      model: {
        ...base.model,
        activeModelId: "quill-agent",
        unlockedModelIds: ["tab-complete", "quill-chat", "quill-agent"],
      },
      editor: { ...base.editor, hunks: [makePendingHunk("h-f1", true)] },
    };
    const handed = stampForemanHandoffOnHunks(act2, ["h-f1"]);
    expect(handed.state.v9.org.seats).toHaveLength(2);
    expect(handed.state.editor.hunks[0]?.handoff).toBeDefined();
    expect(handed.state.editor.hunks[0]?.handoff?.reviewedByTier).toBe("fast");
    expect(handed.events.some((e) => e.type === "HunkHandedOff")).toBe(true);
  });

  it("enforces tier ownership and seat unlocks in Era 3 Org Map and computes shared token budget", () => {
    const base = createInitialState(402);
    const act3: GameState = syncOrgSeatsForAct({
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior" },
      model: {
        ...base.model,
        activeModelId: "quill-agent",
        unlockedModelIds: ["tab-complete", "quill-chat", "quill-agent"],
      },
    });
    expect(act3.v9.org.seats).toHaveLength(8);
    expect(act3.v9.org.seats.filter((s) => s.enabled)).toHaveLength(5);

    // Rejects unowned tier or locked extra seat
    expect(assignRoleSeat(act3, "seat-reviewer-1", "heavy").events[0]?.type).toBe(
      "CommandRejected",
    );
    expect(assignRoleSeat(act3, "seat-coder-2", "fast").events[0]?.type).toBe("CommandRejected");

    // Accepts owned tier on enabled seat
    const assigned = assignRoleSeat(act3, "seat-planner-1", "workhorse");
    expect(assigned.events).toEqual([
      { type: "RoleSeatAssigned", seatId: "seat-planner-1", role: "planner", tier: "workhorse" },
    ]);
    const split = computeOrgTokenBudgetSplit(assigned.state);
    expect(split.activeSeatCount).toBeGreaterThanOrEqual(4);
    expect(split.perSeatShare).toBeLessThan(1);
  });

  it("runs fallible Era 3 reviewer catch rolls (never 100% oracle) and escalates gatekeeper risky hunks", () => {
    let sawCatch = false;
    let sawMiss = false;
    for (let seed = 1; seed <= 40; seed += 1) {
      const base = createInitialState(seed);
      const act3: GameState = syncOrgSeatsForAct({
        ...base,
        clock: { ...base.clock, act: 3, careerLevel: "senior", elapsedSec: seconds(50) },
        model: {
          ...base.model,
          activeModelId: "quill-agent",
          unlockedModelIds: ["tab-complete", "quill-chat", "quill-agent"],
        },
        v9: {
          ...base.v9,
          org: { ...base.v9.org, lastEscalationAtSec: seconds(45) },
        },
        editor: { ...base.editor, hunks: [makePendingHunk("h-org-1", true, "logic")] },
      });
      // Use two_key on feature ticket with single fast reviewer -> fallible!
      const res = tickEra3OrgReview(act3);
      if (res.events.some((e) => e.type === "BugCaught")) sawCatch = true;
      if (res.events.some((e) => e.type === "HunkAccepted" && e.hadBug)) sawMiss = true;
      if (sawCatch && sawMiss) break;
    }
    expect(sawCatch).toBe(true);
    expect(sawMiss).toBe(true);
    expect(effectiveReviewerSeatCatchRate(createInitialState(1), "heavy")).toBeLessThan(1);
  });

  it("has Fixer seat auto-handle routine incidents while escalating critical/security incidents to player", () => {
    const base = createInitialState(403);
    const act3 = syncOrgSeatsForAct({
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior", elapsedSec: seconds(120) },
      model: {
        ...base.model,
        activeModelId: "quill-agent",
        unlockedModelIds: ["tab-complete", "quill-chat", "quill-agent"],
      },
    });

    const routineIncidentState: GameState = {
      ...act3,
      events: {
        ...act3.events,
        activeEvent: {
          kind: "incident",
          id: "inc-routine",
          bugId: "bug-routine",
          ticketId: "t3-01-landing-page",
          bugType: "off_by_one",
          severity: "minor",
          errorCode: "ERR_RANGE_BOUNDS",
          startedAtSec: seconds(100),
          elapsedSec: seconds(10),
          logLines: [],
          matchedCount: 0,
          requiredMatches: 3,
          phase: "triage",
        },
      },
    };
    const handled = tickFixerSeatIncident(routineIncidentState);
    expect(handled.state.events.activeEvent).toBeNull();
    expect(handled.state.v9.org.fixerIncidentsHandled).toBe(1);
    expect(handled.events.some((e) => e.type === "FixerHandledIncident")).toBe(true);

    // Critical security incident is NEVER auto-handled by Fixer
    const routineEvent = routineIncidentState.events.activeEvent;
    expect(routineEvent?.kind).toBe("incident");
    if (routineEvent?.kind !== "incident") return;
    const criticalState: GameState = {
      ...routineIncidentState,
      events: {
        ...routineIncidentState.events,
        activeEvent: {
          ...routineEvent,
          id: "inc-crit",
          bugType: "hardcoded_secret",
          severity: "critical",
        },
      },
    };
    const untouched = tickFixerSeatIncident(criticalState);
    expect(untouched.state.events.activeEvent?.kind).toBe("incident");
    expect(untouched.events).toEqual([]);
  });

  it("exercises Era 3 gatekeeper risky, fan_out conflict, two-key disagreement, low-confidence, and fallback branches", () => {
    const base = createInitialState(404);
    const act3 = syncOrgSeatsForAct({
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior", elapsedSec: seconds(200) },
      model: {
        ...base.model,
        activeModelId: "quill-swarm",
        unlockedModelIds: ["tab-complete", "quill-chat", "quill-agent", "quill-swarm"],
      },
      upgrades: { ...base.upgrades, tools: { extra_org_seat: 3 } },
    });

    // Gatekeeper pauses risky hunk into escalation queue
    const gateRes = tickEra3OrgReview({
      ...act3,
      v9: {
        ...act3.v9,
        org: {
          ...act3.v9.org,
          routing: { ...act3.v9.org.routing, feature: "gatekeeper" },
        },
      },
      editor: { ...act3.editor, hunks: [makePendingHunk("h-risky", true, "risky")] },
    });
    expect(gateRes.events.some((e) => e.type === "EscalationQueued")).toBe(true);

    // Null primary reviewer accepts pending hunk directly; yoloMode skips org review
    const noReviewerSeats = act3.v9.org.seats.map((s) =>
      s.role === "reviewer" ? { ...s, tier: null } : s,
    );
    const noRevRes = tickEra3OrgReview({
      ...act3,
      v9: { ...act3.v9, org: { ...act3.v9.org, seats: noReviewerSeats } },
      editor: { ...act3.editor, hunks: [makePendingHunk("h-norev", false, "logic")] },
    });
    expect(noRevRes.events.some((e) => e.type === "HunkAccepted")).toBe(true);
    expect(
      tickEra3OrgReview({
        ...act3,
        upgrades: { ...act3.upgrades, toggles: { ...act3.upgrades.toggles, yoloMode: true } },
        editor: { ...act3.editor, hunks: [makePendingHunk("h-yolo", false, "logic")] },
      }).events,
    ).toEqual([]);

    // Fan-out conflict + two-key disagreement across seeds
    const twoRevSeats = act3.v9.org.seats.map((s) =>
      s.seatId === "seat-reviewer-2" ? { ...s, enabled: true, tier: "starter" as const } : s,
    );
    let sawConflict = false;
    let sawDisagree = false;
    for (let seed = 1; seed <= 40; seed += 1) {
      const seeded = { ...act3, rng: createInitialState(seed).rng };
      const fanOutRes = tickEra3OrgReview({
        ...seeded,
        v9: {
          ...seeded.v9,
          org: {
            ...seeded.v9.org,
            routing: { ...seeded.v9.org.routing, feature: "fan_out" },
          },
        },
        editor: { ...seeded.editor, hunks: [makePendingHunk("h-fo", false, "logic")] },
      });
      if (
        fanOutRes.events.some((e) => e.type === "EscalationQueued" && e.reason === "merge_conflict")
      ) {
        sawConflict = true;
      }
      const twoKeyRes = tickEra3OrgReview({
        ...seeded,
        v9: {
          ...seeded.v9,
          org: {
            ...seeded.v9.org,
            seats: twoRevSeats,
            routing: { ...seeded.v9.org.routing, feature: "two_key" },
          },
        },
        editor: { ...seeded.editor, hunks: [makePendingHunk("h-2k", seed % 2 === 0, "logic")] },
      });
      if (
        twoKeyRes.events.some(
          (e) => e.type === "EscalationQueued" && e.reason === "reviewer_disagreement",
        )
      ) {
        sawDisagree = true;
      }
      if (sawConflict && sawDisagree) break;
    }
    expect(sawConflict).toBe(true);
    expect(sawDisagree).toBe(true);
  });
});
