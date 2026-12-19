import { sumUpgradeEffect } from "../formulas";
import type { GameState } from "../state";
import { createDefaultEra3Seats, DEFAULT_PLAYBOOK_ROUTING } from "../state-v9";
import type { SquadConfigState } from "../state-v9";
import { reject } from "../step-result";
import type { StepResult } from "../step-result";
import { getOwnedModelTiers } from "./agent-org";

const SQUAD_NAMES: readonly string[] = ["Squad Alpha", "Squad Beta", "Squad Gamma", "Squad Delta"];

const MAX_SQUADS = 4;

/** Ensures Multi-Squad count matches `1 + squad_unlock` upgrade levels (capped at 4 squads). */
export function syncSquadSlots(state: GameState): GameState {
  const unlockLevels = Math.max(0, Math.trunc(sumUpgradeEffect(state, "squad_unlock")));
  const desired = Math.min(MAX_SQUADS, 1 + unlockLevels);
  if (state.v9.endless.squads.length >= desired) return state;

  const owned = getOwnedModelTiers(state);
  const top = owned[0] ?? "workhorse";
  const second = owned.find((t) => t !== top && t !== "starter") ?? top;
  const nextSquads: SquadConfigState[] = [...state.v9.endless.squads];
  for (let i = nextSquads.length; i < desired; i += 1) {
    nextSquads.push({
      id: `squad-${String(i + 1)}`,
      name: SQUAD_NAMES[i] ?? `Squad ${String(i + 1)}`,
      seats: createDefaultEra3Seats(top, second),
      routing: DEFAULT_PLAYBOOK_ROUTING,
    });
  }
  return {
    ...state,
    v9: { ...state.v9, endless: { ...state.v9.endless, squads: nextSquads } },
  };
}

/** Switches the active Endless Squad, swapping its per-squad seats & routing into `v9.org`. */
export function switchSquad(state: GameState, squadIndex: number): StepResult {
  const synced = syncSquadSlots(state);
  if (
    !Number.isInteger(squadIndex) ||
    squadIndex < 0 ||
    squadIndex >= synced.v9.endless.squads.length
  ) {
    return reject(state, "SwitchSquad", "not_found");
  }
  if (squadIndex === synced.v9.endless.activeSquadIndex) return { state: synced, events: [] };

  const savedSquads = synced.v9.endless.squads.map((sq, idx) =>
    idx === synced.v9.endless.activeSquadIndex
      ? { ...sq, seats: synced.v9.org.seats, routing: synced.v9.org.routing }
      : sq,
  );
  const target = savedSquads[squadIndex];
  if (target === undefined) return reject(state, "SwitchSquad", "not_found");

  return {
    state: {
      ...synced,
      v9: {
        ...synced.v9,
        org: { ...synced.v9.org, seats: target.seats, routing: target.routing },
        endless: {
          ...synced.v9.endless,
          activeSquadIndex: squadIndex,
          squads: savedSquads,
        },
      },
    },
    events: [{ type: "SquadSwitched", activeSquadIndex: squadIndex, squadId: target.id }],
  };
}
