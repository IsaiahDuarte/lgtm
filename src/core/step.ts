import type { Command } from "./commands";
import { tickEconomy } from "./economy/income";
import { tickAgentAndYolo } from "./editor/automation";
import { tickEditorStreamingWithAutoScan } from "./editor/prompt";
import type { DomainEvent } from "./events";
import { tickBoss } from "./events/bosses";
import { tickChallenge } from "./events/challenges";
import { tickEvents } from "./events/events";
import { tickPipeline } from "./pipeline/pipeline";
import { evaluateAchievements } from "./progression/achievements";
import { maybePromoteAct1ToAct2 } from "./progression/acts";
import { effectiveCareerXp, isDeadTime } from "./selectors/selectors";
import { triggerSquawk } from "./squawk/squawk";
import { tickSquawkAmbient } from "./squawk/squawk-ambient";
import { DAY_DURATION_SEC } from "./state";
import type { GameState } from "./state";
import { dispatchCommand } from "./step-dispatch";
import { mergeResult, reject } from "./step-result";
import type { StepResult } from "./step-result";
import { addSeconds, seconds } from "./units";
import type { Seconds } from "./units";
import { reactV6 } from "./v6/react-v6";
import { tickV6 } from "./v6/tick-v6";
import { reactV9 } from "./v9/react-v9";
import { tickV9 } from "./v9/tick-v9";

export type { StepResult } from "./step-result";

const GAME_START_BEAT_ID = "game_start_emitted";

function maybeEmitGameStart(state: GameState): StepResult {
  if (state.story.firedBeatIds.includes(GAME_START_BEAT_ID)) {
    return { state, events: [] };
  }
  const marked: GameState = {
    ...state,
    story: { ...state.story, firedBeatIds: [...state.story.firedBeatIds, GAME_START_BEAT_ID] },
  };
  return triggerSquawk(marked, { kind: "game_start" });
}

function advanceClockAndStats(state: GameState, dt: Seconds): GameState {
  const dead = isDeadTime(state);
  return {
    ...state,
    clock: {
      ...state.clock,
      elapsedSec: addSeconds(state.clock.elapsedSec, dt),
      dayTimeSec: seconds((state.clock.dayTimeSec + dt) % DAY_DURATION_SEC),
      tickCount: state.clock.tickCount + 1,
    },
    stats: {
      ...state.stats,
      activeTimeSec: addSeconds(state.stats.activeTimeSec, dt),
      deadTimeSec: dead ? addSeconds(state.stats.deadTimeSec, dt) : state.stats.deadTimeSec,
    },
  };
}

function applyTick(state: GameState, dt: Seconds): StepResult {
  if (!Number.isFinite(dt) || dt <= 0) {
    return reject(state, "Tick", "invalid_dt");
  }
  const events: DomainEvent[] = [];
  const startRes = maybeEmitGameStart(state);
  events.push(...startRes.events);

  const tickedClock = advanceClockAndStats(startRes.state, dt);
  if (tickedClock.v6.rewrite !== null) {
    const rwRes = tickV6(tickedClock, dt);
    return { state: rwRes.state, events: [...events, ...rwRes.events] };
  }
  const econRes = tickEconomy(tickedClock, dt);
  events.push(...econRes.events);

  const streamRes = tickEditorStreamingWithAutoScan(econRes.state, dt);
  events.push(...streamRes.events);
  const autoRes = tickAgentAndYolo(streamRes.state, dt);
  events.push(...autoRes.events);

  const pipeRes = tickPipeline(autoRes.state, dt);
  events.push(...pipeRes.events);

  const eventsRes = tickEvents(pipeRes.state, dt);
  events.push(...eventsRes.events);
  const chalRes = tickChallenge(eventsRes.state, dt);
  events.push(...chalRes.events);
  const bossRes = tickBoss(chalRes.state, dt);
  events.push(...bossRes.events);
  const squawkRes = tickSquawkAmbient(bossRes.state);
  events.push(...squawkRes.events);
  const v6Res = tickV6(squawkRes.state, dt);
  events.push(...v6Res.events);
  const v9Res = tickV9(v6Res.state, dt);
  events.push(...v9Res.events);
  return { state: v9Res.state, events };
}

/**
 * Pure total state transition function: the single entry point for all game state updates.
 * Randomness is drawn exclusively from `state.rng` via `drawFrom()` so no external RNG can drift.
 */
export function step(state: GameState, command: Command): StepResult {
  const result =
    command.type === "Tick" ? applyTick(state, command.dt) : dispatchCommand(state, command);
  if (result.events.length === 1 && result.events[0]?.type === "CommandRejected") {
    return result;
  }
  const reacted = reactV9(reactV6(state, result));
  const afterPromo =
    reacted.state.clock.act === 1 && effectiveCareerXp(reacted.state) > effectiveCareerXp(state)
      ? mergeResult(reacted.events, maybePromoteAct1ToAct2(reacted.state))
      : reacted;
  return mergeResult(afterPromo.events, evaluateAchievements(afterPromo.state));
}
