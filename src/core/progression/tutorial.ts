import type { GameState } from "../state";
import { reject } from "../step-result";
import type { StepResult } from "../step-result";

/**
 * Returns true when the player has finished or outgrown the Act 1 first-PR onboarding intro.
 * Veteran guard: any Act 2+ player or anyone who has shipped >= 1 ticket is treated as past intro.
 */
export function isTutorialIntroCompleted(state: GameState): boolean {
  return (
    state.tutorial.introCompleted ||
    state.clock.act > 1 ||
    state.stats.careerTicketsShipped >= 1 ||
    state.stats.ticketsShipped >= 1
  );
}

/** Persists completion of the first-PR tutorial intro idempotently. */
export function completeTutorialIntro(state: GameState): StepResult {
  if (state.tutorial.introCompleted) {
    return { state, events: [] };
  }
  return {
    state: {
      ...state,
      tutorial: { ...state.tutorial, introCompleted: true },
    },
    events: [{ type: "TutorialIntroCompleted" }],
  };
}

/** Dismisses a persisted onboarding step ID idempotently. */
export function dismissTutorialStep(state: GameState, stepId: string): StepResult {
  const trimmed = stepId.trim();
  if (trimmed.length === 0) {
    return reject(state, "DismissTutorialStep", "invalid_state");
  }
  if (state.tutorial.dismissedStepIds.includes(trimmed)) {
    return { state, events: [] };
  }
  return {
    state: {
      ...state,
      tutorial: {
        ...state.tutorial,
        dismissedStepIds: [...state.tutorial.dismissedStepIds, trimmed],
      },
    },
    events: [{ type: "TutorialStepDismissed", stepId: trimmed }],
  };
}

/** Re-arms Act 1 in-game tutorial hints by clearing dismissed steps and intro completion. */
export function resetTutorial(state: GameState): StepResult {
  if (state.clock.act !== 1) {
    return reject(state, "ResetTutorial", "invalid_state");
  }
  if (!state.tutorial.introCompleted && state.tutorial.dismissedStepIds.length === 0) {
    return { state, events: [] };
  }
  return {
    state: {
      ...state,
      tutorial: { ...state.tutorial, introCompleted: false, dismissedStepIds: [] },
    },
    events: [],
  };
}
