import type { DomainEvent } from "../events";
import type { GameState } from "../state";
import type { StepResult } from "../step-result";
import type { Seconds } from "../units";
import { tickPromptLatch } from "./act1-automation";
import { tickEndlessOkr } from "./endless-org";
import { tickFixerSeatIncident } from "./org-handoff";

/**
 * Advances time-driven V9 systems on every Tick:
 * Act 1 Prompt Latch, Era 3 Fixer Seat incident handling, and Endless Quarterly OKRs.
 * (Era 3 Fallible Org Playbook Review runs inside `tickRiskPolicySwarm` before auto-prompt.)
 */
export function tickV9(state: GameState, dt: Seconds): StepResult {
  const events: DomainEvent[] = [];
  let current = state;

  const latch = tickPromptLatch(current, dt);
  current = latch.state;
  events.push(...latch.events);

  const fixer = tickFixerSeatIncident(current);
  current = fixer.state;
  events.push(...fixer.events);

  const okr = tickEndlessOkr(current, dt);
  current = okr.state;
  events.push(...okr.events);

  return { state: current, events };
}
