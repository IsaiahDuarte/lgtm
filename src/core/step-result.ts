import type { Command } from "./commands";
import type { CommandRejectionReason, DomainEvent } from "./events";
import type { GameState } from "./state";

/** Output of a single pure state transition. */
export interface StepResult {
  readonly state: GameState;
  readonly events: readonly DomainEvent[];
}

/** Result of allocating the next deterministic runtime entity ID from state.nextEntitySeq. */
export interface AllocatedEntityId {
  readonly id: string;
  readonly state: GameState;
}

/** Returns the state unchanged alongside a typed CommandRejected event. */
export function reject(
  state: GameState,
  commandType: Command["type"],
  reason: CommandRejectionReason,
): StepResult {
  return {
    state,
    events: [{ type: "CommandRejected", commandType, reason }],
  };
}

/** Allocates a deterministic entity ID using the monotonic nextEntitySeq counter. */
export function allocateEntityId(state: GameState, prefix: string): AllocatedEntityId {
  const seq = state.nextEntitySeq;
  return {
    id: `${prefix}-${String(seq)}`,
    state: { ...state, nextEntitySeq: seq + 1 },
  };
}

/** Combines a previous event list with a follow-up StepResult. */
export function mergeResult(priorEvents: readonly DomainEvent[], next: StepResult): StepResult {
  if (priorEvents.length === 0) {
    return next;
  }
  if (next.events.length === 0) {
    return { state: next.state, events: priorEvents };
  }
  return { state: next.state, events: [...priorEvents, ...next.events] };
}
