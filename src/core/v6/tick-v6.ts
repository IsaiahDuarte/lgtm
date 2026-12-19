import type { DomainEvent } from "../events";
import type { GameState } from "../state";
import type { StepResult } from "../step-result";
import type { Seconds } from "../units";
import { tickAutopilot } from "./autopilot";
import { tickMergeLord } from "./quirks";
import { tickRewrite } from "./rewrite";
import { tickSurge } from "./surges";
import { tickVibeCheck } from "./vibe-check";

/**
 * Advances all time-driven V6 systems on every Tick:
 * Vibe Check 1.2s reveal, Merge Lord duration, Viral Surge windows, Rewrite minigame, and Autopilot.
 */
export function tickV6(state: GameState, dt: Seconds): StepResult {
  const events: DomainEvent[] = [];
  let current = state;

  const rw = tickRewrite(current, dt);
  current = rw.state;
  events.push(...rw.events);

  if (current.v6.rewrite !== null) {
    return { state: current, events };
  }

  const vibe = tickVibeCheck(current);
  current = vibe.state;
  events.push(...vibe.events);

  const ml = tickMergeLord(current, dt);
  current = ml.state;
  events.push(...ml.events);

  const surge = tickSurge(current, dt);
  current = surge.state;
  events.push(...surge.events);

  const ap = tickAutopilot(current, dt);
  current = ap.state;
  events.push(...ap.events);

  return { state: current, events };
}
