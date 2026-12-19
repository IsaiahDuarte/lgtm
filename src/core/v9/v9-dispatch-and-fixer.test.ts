import { describe, expect, it } from "vitest";
import type { EditorHunk } from "../domain-types";
import { selectAct1AutomationView } from "../selectors/v9-selectors";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { ratio, seconds, tokens } from "../units";
import { stampForemanHandoffOnHunks, tickFixerSeatIncident } from "./org-handoff";

function makeBoilerplateBugHunk(): EditorHunk {
  return {
    id: "h-bp-bug",
    laneIndex: 0,
    ticketId: "t-01-blue-button",
    templateId: "ht-1",
    filePath: "src/types.ts",
    lines: [{ lineNumber: 1, kind: "add", text: "export type A = any;" }],
    status: "pending",
    streamProgress: ratio(1),
    bug: {
      id: "b-n1",
      bugType: "n_plus_one",
      severity: "minor",
      lineIndex: 0,
      tell: "N+1 query",
    },
    reviewedByPlayer: false,
    createdAtSec: seconds(1),
    riskTag: "boilerplate",
  };
}

describe("V9 command dispatch, batch skim edge cases, Foreman clean handoffs, and Endless Fixer", () => {
  it("routes all 8 V9 commands through step() and handles batch skim & Foreman handoffs", () => {
    const base = createInitialState(807);
    const cmds = [
      { type: "TogglePromptLatch" as const },
      { type: "BatchSkimBoilerplate" as const },
      { type: "RespondTeachOffer" as const, accept: false },
      { type: "AssignRoleSeat" as const, seatId: "seat-coder-1", tier: null },
      {
        type: "SetPlaybookRouting" as const,
        riskClass: "risky" as const,
        playbook: "gatekeeper" as const,
      },
      { type: "ResolveEscalation" as const, escalationId: "missing", decision: "approve" as const },
      { type: "PickPostmortemPerk" as const, perkId: "missing" },
      { type: "SwitchSquad" as const, squadIndex: 99 },
    ];
    for (const cmd of cmds) {
      expect(step(base, cmd).events.length).toBeGreaterThanOrEqual(0);
    }
    expect(step(base, { type: "SwitchSquad", squadIndex: 0 }).events).toEqual([]);

    const bpHunk = makeBoilerplateBugHunk();
    const skimState: GameState = {
      ...base,
      currencies: { ...base.currencies, tokens: tokens(0) },
      upgrades: { ...base.upgrades, tools: { prompt_latch: 1 }, skills: { skim_accuracy: 1 } },
      v9: { ...base.v9, promptLatchActive: true },
      editor: { ...base.editor, hunks: [bpHunk] },
    };
    expect(selectAct1AutomationView(skimState).pendingBoilerplateCount).toBe(1);
    expect(step(skimState, { type: "BatchSkimBoilerplate" }).events[0]?.type).toBe(
      "CommandRejected",
    );
    const missed = step(
      {
        ...skimState,
        clock: { ...skimState.clock, act: 2 },
        currencies: { ...skimState.currencies, tokens: tokens(50) },
      },
      { type: "BatchSkimBoilerplate" },
    );
    expect(missed.events.some((e) => e.type === "BatchSkimCompleted" && e.bugsMissed === 1)).toBe(
      true,
    );

    const act2Clean: GameState = {
      ...base,
      clock: { ...base.clock, act: 2, careerLevel: "mid" },
      model: {
        ...base.model,
        activeModelId: "quill-agent",
        unlockedModelIds: ["tab-complete", "quill-chat", "quill-agent"],
      },
      editor: { ...base.editor, hunks: [{ ...bpHunk, bug: null }] },
    };
    expect(stampForemanHandoffOnHunks(act2Clean, ["h-bp-bug"]).events).toHaveLength(1);
  });

  it("gates Endless major incident Fixer auto-handling to heavy/flagship tiers", () => {
    const base = createInitialState(808);
    const endlessMajor: GameState = {
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior", elapsedSec: seconds(3000) },
      ending: {
        chosenEndingId: "ending_review_true",
        unlockedEndingIds: ["ending_review_true"],
        endlessUnlocked: true,
        endlessActive: true,
        reachedAtSec: seconds(2500),
      },
      v9: {
        ...base.v9,
        org: {
          ...base.v9.org,
          seats: [{ seatId: "seat-fixer-1", role: "fixer", tier: "fast", enabled: true }],
        },
      },
      events: {
        ...base.events,
        activeEvent: {
          kind: "incident",
          id: "inc-endless-major",
          bugId: "bug-major",
          ticketId: "t3-01-landing-page",
          bugType: "null_check",
          severity: "major",
          errorCode: "ERR_NULL",
          startedAtSec: seconds(2950),
          elapsedSec: seconds(30),
          logLines: [],
          matchedCount: 0,
          requiredMatches: 3,
          phase: "triage",
        },
      },
    };
    expect(tickFixerSeatIncident(endlessMajor).events).toEqual([]);
    const heavyFixer: GameState = {
      ...endlessMajor,
      v9: {
        ...endlessMajor.v9,
        org: {
          ...endlessMajor.v9.org,
          seats: [{ seatId: "seat-fixer-1", role: "fixer", tier: "heavy", enabled: true }],
        },
      },
    };
    expect(
      tickFixerSeatIncident(heavyFixer).events.some((e) => e.type === "FixerHandledIncident"),
    ).toBe(true);
  });
});
