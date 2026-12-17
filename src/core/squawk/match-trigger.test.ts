import { describe, expect, it } from "vitest";
import { matchesTriggerExact, matchesTriggerFallback } from "./match-trigger";

describe("Squawk trigger matching", () => {
  it("matches exact and fallback SquawkTrigger variants exhaustively", () => {
    expect(
      matchesTriggerExact(
        { kind: "model_drop", modelId: "quill-chat" },
        { kind: "model_drop", modelId: "quill-chat" },
      ),
    ).toBe(true);
    expect(
      matchesTriggerExact(
        { kind: "incident_start", scripted: true, bugType: "stub" },
        { kind: "incident_start", scripted: true, bugType: "stub" },
      ),
    ).toBe(true);
    expect(
      matchesTriggerFallback(
        { kind: "incident_start", scripted: true },
        { kind: "incident_start", scripted: true, bugType: "stub" },
      ),
    ).toBe(true);
    expect(
      matchesTriggerExact(
        { kind: "incident_resolved", tier: "S" },
        { kind: "incident_resolved", tier: "S" },
      ),
    ).toBe(true);
    expect(
      matchesTriggerFallback(
        { kind: "incident_resolved" },
        { kind: "incident_resolved", tier: "A" },
      ),
    ).toBe(true);
    expect(
      matchesTriggerExact(
        { kind: "milestone", milestoneId: "m1" },
        { kind: "milestone", milestoneId: "m1" },
      ),
    ).toBe(true);
    expect(
      matchesTriggerFallback({ kind: "milestone" }, { kind: "milestone", milestoneId: "m1" }),
    ).toBe(true);
    expect(
      matchesTriggerExact(
        { kind: "deploy_buggy", bugType: "stub" },
        { kind: "deploy_buggy", bugType: "stub" },
      ),
    ).toBe(true);
    expect(
      matchesTriggerFallback({ kind: "deploy_buggy" }, { kind: "deploy_buggy", bugType: "stub" }),
    ).toBe(true);
    expect(
      matchesTriggerExact(
        { kind: "dm_decision", decisionKind: "skip_tests" },
        { kind: "dm_decision", decisionKind: "skip_tests" },
      ),
    ).toBe(true);
    expect(matchesTriggerExact({ kind: "deploy_clean" }, { kind: "deploy_clean" })).toBe(true);
    expect(matchesTriggerFallback({ kind: "deploy_clean" }, { kind: "deploy_clean" })).toBe(false);
  });
});
