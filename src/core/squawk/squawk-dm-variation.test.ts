import { describe, expect, it } from "vitest";
import { CORE_TUNING } from "../content/events";
import { parseSave, serializeSave } from "../save/save-codec";
import { validateSquawkState } from "../save/validate-squawk";
import type { SquawkDmDecisionKind } from "../squawk-types";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { seconds } from "../units";
import { triggerSquawk } from "./squawk";

describe("Squawk DM decision anti-repeat & funny banter rotation", () => {
  it("never repeats the same decisionKind or exact lineId back-to-back across 20 calm DM draws", () => {
    const cooldown = CORE_TUNING.squawk.dmDecisionCooldownSec;
    const init = createInitialState(41);
    let state: GameState = {
      ...init,
      tutorial: { ...init.tutorial, introCompleted: true },
      story: {
        ...init.story,
        firedBeatIds: [...init.story.firedBeatIds, "scripted_incident_start"],
      },
      stats: { ...init.stats, ticketsShipped: 2, careerTicketsShipped: 2 },
    };

    const kinds: SquawkDmDecisionKind[] = [];
    const lineIds: string[] = [];

    for (let i = 1; i <= 20; i += 1) {
      const ready: GameState = {
        ...state,
        clock: { ...state.clock, elapsedSec: seconds(cooldown * i + 5) },
        squawk: { ...state.squawk, pendingDmDecision: null },
        events: {
          ...state.events,
          activeEvent: null,
          pendingWarning: null,
          activeChallenge: null,
          nextGoldenPromptAtSec: seconds(999_999),
        },
      };
      const ticked = step(ready, { type: "Tick", dt: seconds(1) });
      const decision = ticked.state.squawk.pendingDmDecision;
      expect(decision).not.toBeNull();
      if (decision === null) return;

      if (kinds.length > 0) {
        expect(decision.kind).not.toBe(kinds[kinds.length - 1]);
      }
      if (lineIds.length > 0) {
        expect(decision.lineId).not.toBe(lineIds[lineIds.length - 1]);
      }
      expect(ticked.state.squawk.lastDmDecisionKind).toBe(decision.kind);

      kinds.push(decision.kind);
      lineIds.push(decision.lineId);
      state = ticked.state;
    }

    // All 5 calm DM kinds should appear across 20 draws
    expect(new Set(kinds).size).toBe(5);

    // Persists lastDmDecisionKind cleanly through save codec round-trip
    const saved = parseSave(serializeSave(state, 1_734_400_000_000));
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.value.state.squawk.lastDmDecisionKind).toBe(state.squawk.lastDmDecisionKind);

    // Rejects invalid lastDmDecisionKind in save payload
    expect(
      validateSquawkState({ lastDmDecisionKind: "bogus_dm" }, createInitialState(1).squawk).ok,
    ).toBe(false);
  });

  it("rotates funny ambient_banter lines without repeating consecutively", () => {
    let state: GameState = {
      ...createInitialState(42),
      clock: { ...createInitialState(42).clock, elapsedSec: seconds(100) },
    };
    const postedLineIds: string[] = [];
    for (let i = 0; i < 8; i += 1) {
      const res = triggerSquawk(
        state,
        { kind: "ambient_banter" },
        { ticketsShipped: 3, incidents: 1 },
      );
      const recentId = res.state.squawk.recentLineIds.at(-1);
      expect(recentId).toBeDefined();
      if (recentId !== undefined) {
        expect(postedLineIds).not.toContain(recentId);
        postedLineIds.push(recentId);
      }
      state = {
        ...res.state,
        clock: { ...res.state.clock, elapsedSec: seconds(res.state.clock.elapsedSec + 40) },
      };
    }
    expect(new Set(postedLineIds).size).toBe(8);
  });
});
