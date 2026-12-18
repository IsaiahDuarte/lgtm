import { describe, expect, it } from "vitest";
import { BUG_TYPE_LIST } from "../content/bugs";
import { parseSave, serializeSave } from "../save/save-codec";
import { createInitialState } from "../state";
import { buildTriageLogLines, classifyIncidentLogLine } from "./incident-helpers";
import { spawnIncident } from "./incidents";

describe("Phase 4 structured IncidentLogLine kind & summary", () => {
  it("classifies error, warn, info, and stack lines with <= 60 char summaries", () => {
    expect(
      classifyIncidentLogLine("ERROR [ERR_NULL_DEREF] TypeError: Cannot read properties of null"),
    ).toEqual({
      kind: "error",
      summary: "[ERR_NULL_DEREF] TypeError: Cannot read properties of null",
    });
    expect(classifyIncidentLogLine("WARN  [ERR_RANGE_BOUNDS] Trailing undefined item").kind).toBe(
      "warn",
    );
    expect(classifyIncidentLogLine("INFO  [HTTP] GET /healthz 200 OK (2ms)").kind).toBe("info");
    expect(classifyIncidentLogLine("  at submitClaimHandler (/srv/app/claims.ts:42:11)").kind).toBe(
      "stack",
    );

    const longUrlLine =
      "ERROR [ERR_NOT_IMPLEMENTED] Failed request on https://claims.internal.bluefin.example.com/api/v2/organizations/bluefin/claims/submit?retry=1&trace=abcdef1234567890";
    const classified = classifyIncidentLogLine(longUrlLine);
    expect(classified.kind).toBe("error");
    expect(classified.summary.length).toBeLessThanOrEqual(60);
    expect(classified.summary.endsWith("…")).toBe(true);
  });

  it("populates kind and <=60 char summary on every generated incident triage log line and round-trips saves", () => {
    const base = createInitialState(91);
    for (const bug of BUG_TYPE_LIST) {
      const built = buildTriageLogLines(base.rng, bug.bugType);
      expect(built.lines.length).toBeGreaterThan(0);
      for (const line of built.lines) {
        expect(line.kind).toMatch(/^(error|warn|info|stack)$/);
        expect(line.summary).toBeDefined();
        expect((line.summary ?? "").length).toBeGreaterThan(0);
        expect((line.summary ?? "").length).toBeLessThanOrEqual(60);
      }
    }

    const spawned = spawnIncident(base, undefined, true);
    const parsed = parseSave(serializeSave(spawned.state, 1_700_000_002));
    expect(parsed.ok).toBe(true);
    if (parsed.ok && parsed.value.state.events.activeEvent?.kind === "incident") {
      expect(
        parsed.value.state.events.activeEvent.logLines.every(
          (l) => l.kind !== undefined && l.summary !== undefined,
        ),
      ).toBe(true);
    }
  });
});
