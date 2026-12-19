import { V6_TUNING } from "../content/v6/tuning-v6";
import type { GameState } from "../state";
import type { PromptStance, RiskPolicy } from "../state-v6";
import { reject } from "../step-result";
import type { StepResult } from "../step-result";

/** Maps the unified Agent Stance to the Act 3 Swarm auto-review RiskPolicy. */
export function riskPolicyForStance(stance: PromptStance): RiskPolicy {
  if (stance === "careful") return "careful";
  if (stance === "yolo") return "yolo";
  return "balanced";
}

/** Returns true when Agent Stance is unlocked (Act 2 + Workstation, or Act 3+). */
export function isStanceUnlocked(state: GameState): boolean {
  if (state.clock.act >= V6_TUNING.riskPolicy.unlockAct) return true;
  if (state.clock.act < V6_TUNING.stances.unlockAct) return false;
  return state.model.unlockedModelIds.includes(V6_TUNING.stances.unlockModelId);
}

/** Switches the unified Agent Stance (`standard` / `careful` / `ultra` / `yolo`) and syncs Swarm risk policy. */
export function setPromptStance(state: GameState, stance: PromptStance): StepResult {
  if (!isStanceUnlocked(state)) {
    return reject(state, "SetPromptStance", "v6_locked");
  }
  const riskPolicy = riskPolicyForStance(stance);
  if (state.v6.stance === stance && state.v6.riskPolicy === riskPolicy) {
    return { state, events: [] };
  }
  return {
    state: {
      ...state,
      v6: { ...state.v6, stance, riskPolicy },
    },
    events: [{ type: "PromptStanceChanged", stance }],
  };
}
