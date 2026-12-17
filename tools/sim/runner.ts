import { CORE_TUNING } from "../../src/core/content/events";
import { createInitialState } from "../../src/core/state";
import { step } from "../../src/core/step";
import { seconds } from "../../src/core/units";
import { createBotMemory, decideNextCommand } from "./human-bot";
import {
  aggregatePersonalityRuns,
  createMetricsTracker,
  finalizeRunMetrics,
  recordStepMetrics,
} from "./metrics";
import {
  CAREFUL_BOT_CONFIG,
  DEFAULT_SIM_SEEDS,
  MAX_SIM_DURATION_SEC,
  SIM_TICK_DT_SEC,
  YOLO_BOT_CONFIG,
} from "./types";
import type { PersonalityConfig, SimRunMetrics, SimSuiteResult } from "./types";

const MAX_COMMANDS_PER_TICK = 4;

/** Options controlling a single Act 1 simulation run. */
export interface RunSimOptions {
  readonly dtSec?: number;
  readonly maxDurationSec?: number;
  readonly targetStoryTickets?: number;
}

/** Runs one deterministic Act 1 session through real core.step() with human-speed bot costs. */
export function runSingleSimulation(
  seed: number,
  config: PersonalityConfig,
  options: RunSimOptions = {},
): SimRunMetrics {
  const dtSec = options.dtSec ?? SIM_TICK_DT_SEC;
  const maxDurationSec = options.maxDurationSec ?? MAX_SIM_DURATION_SEC;
  const targetStoryTickets =
    options.targetStoryTickets ?? CORE_TUNING.economy.act1CompletionTickets;
  const tickCmd = { type: "Tick", dt: seconds(dtSec) } as const;

  let state = createInitialState(seed);
  const bot = createBotMemory(seed);
  const tracker = createMetricsTracker(seed, config.personality);

  while (
    tracker.storyTicketsShipped < targetStoryTickets &&
    state.clock.elapsedSec < maxDurationSec
  ) {
    for (let burst = 0; burst < MAX_COMMANDS_PER_TICK; burst += 1) {
      const cmd = decideNextCommand(state, bot, config);
      if (cmd === null) break;
      const before = state;
      const res = step(state, cmd);
      state = res.state;
      recordStepMetrics(tracker, cmd, before, state, res.events);
      if (tracker.storyTicketsShipped >= targetStoryTickets) break;
    }

    if (tracker.storyTicketsShipped >= targetStoryTickets) break;
    const beforeTick = state;
    const tickRes = step(state, tickCmd);
    state = tickRes.state;
    recordStepMetrics(tracker, tickCmd, beforeTick, state, tickRes.events);
  }

  return finalizeRunMetrics(tracker, state, targetStoryTickets);
}

/** Runs both Careful and YOLO human-speed bots across all seeds and computes cross-parity stats. */
export function runMultiSeedSuite(
  seeds: readonly number[] = DEFAULT_SIM_SEEDS,
  variant = "default",
  options: RunSimOptions = {},
): SimSuiteResult {
  const startedMs = Date.now();
  const carefulRuns = seeds.map((seed) => runSingleSimulation(seed, CAREFUL_BOT_CONFIG, options));
  const yoloRuns = seeds.map((seed) => runSingleSimulation(seed, YOLO_BOT_CONFIG, options));
  const careful = aggregatePersonalityRuns("careful", carefulRuns);
  const yolo = aggregatePersonalityRuns("yolo", yoloRuns);

  const avgTime = (careful.completionTimeSec.mean + yolo.completionTimeSec.mean) / 2;
  const parityDiffPct =
    avgTime > 0
      ? (Math.abs(careful.completionTimeSec.mean - yolo.completionTimeSec.mean) / avgTime) * 100
      : Number.POSITIVE_INFINITY;
  const yoloToCarefulIncidentRatio =
    careful.incidentCount.mean > 0
      ? yolo.incidentCount.mean / careful.incidentCount.mean
      : Number.POSITIVE_INFINITY;

  return {
    variant,
    seeds,
    careful,
    yolo,
    parityDiffPct,
    yoloToCarefulIncidentRatio,
    runtimeMs: Date.now() - startedMs,
  };
}
