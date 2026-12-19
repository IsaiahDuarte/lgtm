import { describe, expect, it } from "vitest";
import type { EditorHunk } from "../domain-types";
import { effectivePromptTokenCost } from "../formulas";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { ratio, seconds, tokens } from "../units";
import {
  batchSkimBoilerplate,
  tickPromptLatch,
  togglePromptLatch,
  tryPairAgentLiteOnCompletedHunks,
} from "./act1-automation";

function makeHunk(
  id: string,
  riskTag: "boilerplate" | "logic" | "risky",
  withBug: boolean,
): EditorHunk {
  return {
    id,
    laneIndex: 0,
    ticketId: "t-01-blue-button",
    templateId: "ht-1",
    filePath: riskTag === "boilerplate" ? "src/components/Button.tsx" : "src/api/claims.ts",
    lines: [
      {
        lineNumber: 1,
        kind: "add",
        text: withBug ? "return record.value;" : "return record?.value ?? 0;",
        ...(withBug ? { fixedText: "return record?.value ?? 0;", fixedKind: "add" as const } : {}),
      },
    ],
    status: "pending",
    streamProgress: ratio(1),
    bug: withBug
      ? { id: `bug-${id}`, bugType: "null_check", severity: "minor", lineIndex: 0, tell: "Null" }
      : null,
    reviewedByPlayer: false,
    createdAtSec: seconds(0),
    riskTag,
  };
}

describe("V9 Act 1 automation: Prompt Latch, Batch Skim, and Pair Agent Lite", () => {
  it("toggles Prompt Latch when owned, auto-prompts until tokens empty, and releases automatically", () => {
    const base = createInitialState(201);
    expect(togglePromptLatch(base).events[0]?.type).toBe("CommandRejected");

    const promptCost = effectivePromptTokenCost(base);
    const owned: GameState = {
      ...base,
      upgrades: { ...base.upgrades, tools: { prompt_latch: 1 } },
      currencies: { ...base.currencies, tokens: tokens(promptCost) },
      agentAutoPromptCooldownSec: seconds(0),
    };
    const on = togglePromptLatch(owned, true);
    expect(on.state.v9.promptLatchActive).toBe(true);
    expect(on.events).toEqual([{ type: "PromptLatchToggled", active: true }]);

    // Prompt Latch spends the final token, streams a hunk, and turns itself off when dry
    const ticked = tickPromptLatch(on.state, seconds(0.2));
    expect(ticked.events.some((e) => e.type === "HunkStreamed")).toBe(true);
    expect(ticked.state.v9.promptLatchActive).toBe(false);
    expect(ticked.events.some((e) => e.type === "PromptLatchToggled" && !e.active)).toBe(true);
  });

  it("batch-skims pending boilerplate hunks while leaving logic and risky hunks manual", () => {
    const base = createInitialState(202);
    expect(batchSkimBoilerplate(base).events[0]?.type).toBe("CommandRejected");

    const ready: GameState = {
      ...base,
      upgrades: { ...base.upgrades, skills: { skim_accuracy: 2 } },
      editor: {
        ...base.editor,
        hunks: [
          makeHunk("h-b1", "boilerplate", false),
          makeHunk("h-b2", "boilerplate", true),
          makeHunk("h-l1", "logic", false),
          makeHunk("h-r1", "risky", true),
        ],
      },
    };
    const res = batchSkimBoilerplate(ready);
    expect(res.events.some((e) => e.type === "BatchSkimCompleted" && e.skimmedCount === 2)).toBe(
      true,
    );
    const logic = res.state.editor.hunks.find((h) => h.id === "h-l1");
    const risky = res.state.editor.hunks.find((h) => h.id === "h-r1");
    expect(logic?.status).toBe("pending");
    expect(risky?.status).toBe("pending");
  });

  it("evaluates Pair Agent Lite only on boilerplate hunks and lets missed bugs escape", () => {
    let sawCleanAutoApprove = false;
    let sawMissedEscape = false;
    let sawCaughtBug = false;

    for (let seed = 1; seed <= 80; seed += 1) {
      const base = createInitialState(seed);
      const state: GameState = {
        ...base,
        upgrades: { ...base.upgrades, tools: { pair_agent_lite: 1 } },
        editor: {
          ...base.editor,
          hunks: [
            makeHunk("h-b-clean", "boilerplate", false),
            makeHunk("h-b-bug", "boilerplate", true),
            makeHunk("h-risky", "risky", true),
          ],
        },
      };
      const res = tryPairAgentLiteOnCompletedHunks(state, ["h-b-clean", "h-b-bug", "h-risky"]);
      // Never auto-approves risky hunks
      expect(res.state.editor.hunks.find((h) => h.id === "h-risky")?.status).toBe("pending");

      for (const ev of res.events) {
        if (ev.type !== "PairAgentLiteEvaluated") continue;
        if (!ev.hadBug) sawCleanAutoApprove = true;
        if (ev.hadBug && ev.caughtBug) sawCaughtBug = true;
        if (ev.hadBug && !ev.caughtBug) sawMissedEscape = true;
      }
      if (sawCleanAutoApprove && sawMissedEscape && sawCaughtBug) break;
    }

    expect(sawCleanAutoApprove).toBe(true);
    expect(sawCaughtBug).toBe(true);
    expect(sawMissedEscape).toBe(true);
  });
});
