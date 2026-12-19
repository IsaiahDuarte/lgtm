import { V6_TUNING } from "../content/v6/tuning-v6";
import type { GameState } from "../state";
import type { PromptStance } from "../state-v6";
import { reject } from "../step-result";
import type { StepResult } from "../step-result";

/** Returns true when Prompt Strategy Cards are unlocked (Act 2+ and Quill Agent unlocked). */
export function isStanceUnlocked(state: GameState): boolean {
  if (state.clock.act < V6_TUNING.stances.unlockAct) return false;
  return state.model.unlockedModelIds.includes(V6_TUNING.stances.unlockModelId);
}

/** Switches the active Prompt Strategy Card stance (`standard` / `careful` / `ultra` / `yolo`). */
export function setPromptStance(state: GameState, stance: PromptStance): StepResult {
  if (!isStanceUnlocked(state)) {
    return reject(state, "SetPromptStance", "v6_locked");
  }
  if (state.v6.stance === stance) {
    return { state, events: [] };
  }
  return {
    state: {
      ...state,
      v6: { ...state.v6, stance },
    },
    events: [{ type: "PromptStanceChanged", stance }],
  };
}
