import { V6_TUNING } from "../content/v6/tuning-v6";
import type { DomainEvent } from "../events";
import type { GameState } from "../state";
import type { StepResult } from "../step-result";
import { ratio } from "../units";

/** Returns true when Tech Debt is active (Act 2+, per spec §2.0.6). */
export function canAccrueTechDebt(state: GameState): boolean {
  return state.clock.act >= V6_TUNING.techDebt.startAct;
}

/** Clamps a Tech Debt delta into [0, 1], emitting TechDebtChanged on 10% step crossings and RewriteAvailable at 100%. */
export function applyTechDebtDelta(state: GameState, delta: number): StepResult {
  if (delta === 0 || !canAccrueTechDebt(state)) return { state, events: [] };
  const prev = state.v6.debt.level01;
  const next = ratio(Math.min(1, Math.max(0, prev + delta)));
  if (next === prev) return { state, events: [] };

  const prevStep = Math.floor(prev * 10) * 10;
  const nextStep = Math.floor(next * 10) * 10;
  const hitFull = next >= 1 && !state.v6.debt.rewriteAnnounced;
  const rewriteAnnounced = next < 1 ? false : state.v6.debt.rewriteAnnounced || hitFull;

  const events: DomainEvent[] = [];
  if (nextStep !== prevStep) {
    events.push({ type: "TechDebtChanged", level01: next, stepPct: nextStep });
  }
  if (hitFull) {
    events.push({ type: "RewriteAvailable" });
  }
  return {
    state: {
      ...state,
      v6: {
        ...state.v6,
        debt: { ...state.v6.debt, level01: next, rewriteAnnounced },
      },
    },
    events,
  };
}
