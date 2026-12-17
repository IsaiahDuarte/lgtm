import { describe, expect, it } from "vitest";
import { createInitialState } from "../state";
import { step } from "../step";
import { seconds } from "../units";

describe("incident helper edge cases", () => {
  it("falls back cleanly when an unscripted incident warning references a removed bug and no shipped tickets exist", () => {
    const base = createInitialState(19);
    const staleWarn = {
      ...base,
      sprint: { ...base.sprint, activeTicketId: null, shippedTicketIds: [] },
      events: {
        ...base.events,
        pendingWarning: {
          kind: "incident" as const,
          message: "stale",
          remainingSec: seconds(1),
          incidentBugId: "removed-bug",
          incidentScripted: false,
        },
      },
    };
    const spawned = step(staleWarn, { type: "Tick", dt: seconds(2) });
    expect(spawned.state.events.activeEvent?.kind).toBe("incident");
    if (spawned.state.events.activeEvent?.kind === "incident") {
      expect(spawned.state.events.activeEvent.ticketId.length).toBeGreaterThan(0);
    }
  });
});
