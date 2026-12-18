/** Token fuel gauge drawn inside the dock's Prompt button (◆ pips or an inline bar + `◆ 8/10`). */
import { getDerivedStats } from "../core/selectors/selectors";
import type { GameState } from "../core/state";

/** Largest token tank drawn as discrete pips. */
export const MAX_FUEL_PIPS = 12;

/** Token fuel gauge drawn inside the Prompt button: pips when the tank is small, else a bar. */
export interface DockFuel {
  readonly tokens: number;
  readonly cap: number;
  readonly cost: number;
  /** 0..1 tank level. */
  readonly ratio: number;
  /** Pip count (one per token) when cap ≤ MAX_FUEL_PIPS; null renders an inline bar instead. */
  readonly pips: number | null;
  /** `◆ 8/10` */
  readonly text: string;
}

/** Builds the fuel gauge for the current token tank. */
export function buildFuel(state: GameState): DockFuel {
  const tokens = Math.max(0, Math.floor(state.currencies.tokens));
  const cap = Math.max(1, Math.floor(state.currencies.tokenCap));
  const cost = getDerivedStats(state).promptTokenCost;
  return {
    tokens,
    cap,
    cost,
    ratio: Math.min(1, tokens / cap),
    pips: cap <= MAX_FUEL_PIPS ? cap : null,
    text: `◆ ${String(tokens)}/${String(cap)}`,
  };
}

/** Spoken twin of the gauge for the button's accessible name. */
export function fuelSpoken(fuel: DockFuel): string {
  const each = fuel.cost <= 0 ? "prompts are free" : `${String(fuel.cost)} per prompt`;
  return `${String(fuel.tokens)} of ${String(fuel.cap)} tokens, ${each}`;
}
