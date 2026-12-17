import { describe, expect, it } from "vitest";
import { CORE_TUNING } from "../content/events";
import { ACT1_MODELS } from "../content/models";
import type { EditorHunk } from "../domain-types";
import { createInitialState } from "../state";
import { step } from "../step";
import { ratio, seconds, tokens } from "../units";

function makePendingHunk(withBug: boolean): EditorHunk {
  return {
    id: "hunk-ai",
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

describe("token-costing AI Code Review and token spend events", () => {
  it("emits tokensSpent on HunkStreamed and SkimHunk, rejects broke SkimHunk, and keeps manual review/LGTM free", () => {
    const base = createInitialState(12);
    const prompted = step(base, { type: "Prompt" });
    expect(
      prompted.events.some(
        (e) => e.type === "HunkStreamed" && e.tokensSpent === ACT1_MODELS[0].tokenCost,
      ),
    ).toBe(true);

    const aiCost = CORE_TUNING.review.aiReviewTokenCost;
    const cleanState = { ...base, editor: { ...base.editor, hunks: [makePendingHunk(false)] } };
    const cleanSkim = step(cleanState, { type: "SkimHunk", hunkId: "hunk-ai" });
    expect(cleanSkim.state.currencies.tokens).toBe(base.currencies.tokens - aiCost);
    expect(
      cleanSkim.events.some((e) => e.type === "HunkAccepted" && e.tokensSpent === aiCost),
    ).toBe(true);

    const broke = {
      ...cleanState,
      currencies: { ...cleanState.currencies, tokens: tokens(0) },
    };
    expect(step(broke, { type: "SkimHunk", hunkId: "hunk-ai" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "SkimHunk",
      reason: "insufficient_tokens",
    });

    // Manual Eagle Eye tap and LGTM stay 0 tokens even at 0 tokens
    const brokeBuggy = {
      ...broke,
      editor: { ...broke.editor, hunks: [makePendingHunk(true)] },
    };
    const freeCatch = step(brokeBuggy, { type: "ReviewTapLine", hunkId: "hunk-ai", lineIndex: 1 });
    expect(freeCatch.events.some((e) => e.type === "BugCaught")).toBe(true);
    expect(
      freeCatch.events.some((e) => e.type === "HunkAccepted" && e.tokensSpent === undefined),
    ).toBe(true);
    const freeLgtm = step(brokeBuggy, { type: "AcceptHunk", hunkId: "hunk-ai" });
    expect(freeLgtm.events.some((e) => e.type === "HunkAccepted" && e.viaLgtm)).toBe(true);

    // Active Golden Prompt makes AI Review free (0 tokens)
    const goldenBroke = {
      ...broke,
      events: {
        ...broke.events,
        activeEvent: {
          kind: "golden_prompt" as const,
          id: "gp-free",
          phase: "active" as const,
          remainingSec: seconds(5),
          durationSec: seconds(10),
          speedMultiplier: 5,
        },
      },
    };
    const goldenSkim = step(goldenBroke, { type: "SkimHunk", hunkId: "hunk-ai" });
    expect(goldenSkim.events.some((e) => e.type === "ReviewCompletedClean")).toBe(true);
    expect(
      goldenSkim.events.some((e) => e.type === "HunkAccepted" && e.tokensSpent === undefined),
    ).toBe(true);
  });
});
