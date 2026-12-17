import { createInitialState } from "../../src/core/state";
import { step } from "../../src/core/step";
import { seconds } from "../../src/core/units";
import { createCampaignBotMemory, decideCampaignCommand } from "./bot-campaign";
import {
  aggregateCampaignRuns,
  createCampaignMetricsTracker,
  finalizeCampaignRunMetrics,
  recordCampaignStepMetrics,
} from "./campaign-metrics";
import {
  CAMPAIGN_PROFILES,
  CAMPAIGN_TICK_DT_SEC,
  MAX_CAMPAIGN_DURATION_SEC,
} from "./campaign-types";
import type {
  CampaignPersonalityExtras,
  CampaignRunMetrics,
  CampaignSuiteResult,
} from "./campaign-types";
import { DEFAULT_SIM_SEEDS } from "./types";
import type { PersonalityConfig } from "./types";

const MAX_COMMANDS_PER_TICK = 6;

/** Options controlling a Full V1 3-act campaign simulation run. */
export interface RunCampaignOptions {
  readonly dtSec?: number;
  readonly maxDurationSec?: number;
}

function parityDiffPct(a: number, b: number): number {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return Number.POSITIVE_INFINITY;
  const avg = (a + b) / 2;
  return avg > 0 ? (Math.abs(a - b) / avg) * 100 : Number.POSITIVE_INFINITY;
}

/** Runs one deterministic Full V1 campaign (Act 1 -> Act 2 -> Job Hop -> Act 3 -> Finale). */
export function runSingleCampaignSimulation(
  seed: number,
  config: PersonalityConfig,
  extras: CampaignPersonalityExtras,
  options: RunCampaignOptions = {},
): CampaignRunMetrics {
  const dtSec = options.dtSec ?? CAMPAIGN_TICK_DT_SEC;
  const maxDurationSec = options.maxDurationSec ?? MAX_CAMPAIGN_DURATION_SEC;
  const tickCmd = { type: "Tick", dt: seconds(dtSec) } as const;

  let state = createInitialState(seed);
  const mem = createCampaignBotMemory(seed);
  const tracker = createCampaignMetricsTracker(seed, config.personality);

  while (state.ending === null && state.clock.elapsedSec < maxDurationSec) {
    for (let burst = 0; burst < MAX_COMMANDS_PER_TICK; burst += 1) {
      const cmd = decideCampaignCommand(state, mem, config, extras);
      if (cmd === null) break;
      const before = state;
      const res = step(state, cmd);
      state = res.state;
      recordCampaignStepMetrics(tracker, cmd, before, state, res.events);
      if (state.ending !== null) break;
    }

    if (state.ending !== null) break;
    const beforeTick = state;
    const tickRes = step(state, tickCmd);
    state = tickRes.state;
    recordCampaignStepMetrics(tracker, tickCmd, beforeTick, state, tickRes.events);
  }

  return finalizeCampaignRunMetrics(tracker, state, extras);
}

function runProfileSeeds(
  profileKey: keyof typeof CAMPAIGN_PROFILES,
  seeds: readonly number[],
  options: RunCampaignOptions,
) {
  const profile = CAMPAIGN_PROFILES[profileKey];
  const runs = seeds.map((seed) =>
    runSingleCampaignSimulation(seed, profile.config, profile.extras, options),
  );
  return aggregateCampaignRuns(profileKey, runs);
}

/** Runs both Careful and YOLO human-speed bots across all 3 acts on all given seeds. */
export function runCampaignSuite(
  seeds: readonly number[] = DEFAULT_SIM_SEEDS,
  variant = "v1-default",
  options: RunCampaignOptions = {},
): CampaignSuiteResult {
  const startedMs = Date.now();
  const dtSec = options.dtSec ?? CAMPAIGN_TICK_DT_SEC;
  const careful = runProfileSeeds("careful", seeds, options);
  const yolo = runProfileSeeds("yolo", seeds, options);
  const yoloToCarefulIncidentRatio =
    careful.totalIncidents.mean > 0
      ? yolo.totalIncidents.mean / careful.totalIncidents.mean
      : Number.POSITIVE_INFINITY;

  return {
    variant,
    seeds,
    dtSec,
    careful,
    yolo,
    totalParityDiffPct: parityDiffPct(careful.totalCampaignSec.mean, yolo.totalCampaignSec.mean),
    act2ParityDiffPct: parityDiffPct(careful.act2DurationSec.mean, yolo.act2DurationSec.mean),
    act3ParityDiffPct: parityDiffPct(careful.act3DurationSec.mean, yolo.act3DurationSec.mean),
    yoloToCarefulIncidentRatio,
    runtimeMs: Date.now() - startedMs,
  };
}
