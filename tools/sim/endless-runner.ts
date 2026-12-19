import type { IncidentTier } from "../../src/core/domain-types";
import type { DomainEvent } from "../../src/core/events";
import { getTicketDef } from "../../src/core/progression/tickets";
import type { GameState } from "../../src/core/state";
import { step } from "../../src/core/step";
import { seconds } from "../../src/core/units";
import { decideCampaignCommand } from "./bot-campaign";
import type { CampaignBotMemory } from "./bot-campaign";
import { runSingleCampaignWithFinalState } from "./campaign-runner";
import type { CampaignRunWithFinalState } from "./campaign-runner";
import { CAMPAIGN_PROFILES, CAMPAIGN_TICK_DT_SEC } from "./campaign-types";
import { summarize } from "./stats-math";
import { DEFAULT_SIM_SEEDS } from "./types";
import type { BotPersonality, MetricStats } from "./types";

const MAX_COMMANDS_PER_TICK = 6;
const ENDLESS_WINDOW_SEC = 600;
const RUNTIME_ID_SEPARATOR = "#";

/** Telemetry recorded during a 10-minute post-finale Endless Org simulation slice. */
export interface EndlessRunMetrics {
  readonly seed: number;
  readonly personality: BotPersonality;
  readonly durationSec: number;
  readonly fillerTicketsShipped: number;
  readonly uniqueFillerTemplates: number;
  readonly fillerTemplateIds: readonly string[];
  readonly incidentsTriggered: number;
  readonly incidentsResolved: number;
  readonly fixerIncidentsHandled: number;
  readonly resolutionTierCounts: Readonly<Record<IncidentTier, number>>;
  readonly sTierSharePct: number;
  readonly nonSTierResolutionCount: number;
  readonly okrsStarted: number;
  readonly okrsCompleted: number;
  readonly postmortemPerksPicked: number;
  readonly endlessBossesDefeated: number;
  readonly escalationsPerMin: number;
}

/** Multi-seed aggregate summary for the 10-minute Endless Org simulation suite. */
export interface EndlessSuiteResult {
  readonly variant: string;
  readonly seeds: readonly number[];
  readonly windowSec: number;
  readonly runs: readonly EndlessRunMetrics[];
  readonly uniqueFillerTemplates: MetricStats;
  readonly fillerTicketsShipped: MetricStats;
  readonly incidentsResolved: MetricStats;
  readonly sTierSharePct: MetricStats;
  readonly totalResolutions: number;
  readonly totalNonSTierResolutions: number;
  readonly allSeedsMetVariety: boolean;
  readonly runtimeMs: number;
}

interface EndlessTracker {
  fillerTicketsShipped: number;
  readonly uniqueTemplates: Set<string>;
  incidentsTriggered: number;
  incidentsResolved: number;
  fixerIncidentsHandled: number;
  readonly tierCounts: Record<IncidentTier, number>;
  okrsStarted: number;
  okrsCompleted: number;
  postmortemPerksPicked: number;
  endlessBossesDefeated: number;
  escalationsQueued: number;
}

function baseTicketTemplateId(ticketId: string): string {
  const sep = ticketId.indexOf(RUNTIME_ID_SEPARATOR);
  return sep > 0 ? ticketId.slice(0, sep) : ticketId;
}

function recordEndlessEvents(tracker: EndlessTracker, events: readonly DomainEvent[]): void {
  for (const ev of events) {
    if (ev.type === "TicketShipped") {
      const def = getTicketDef(ev.ticketId);
      if (def.isFiller && def.isBugTicket !== true) {
        tracker.fillerTicketsShipped += 1;
        tracker.uniqueTemplates.add(baseTicketTemplateId(ev.ticketId));
      }
    } else if (ev.type === "IncidentTriggered") {
      tracker.incidentsTriggered += 1;
    } else if (ev.type === "IncidentResolved") {
      tracker.incidentsResolved += 1;
      tracker.tierCounts[ev.tier] += 1;
    } else if (ev.type === "FixerHandledIncident") {
      tracker.fixerIncidentsHandled += 1;
    } else if (ev.type === "QuarterlyOkrStarted") {
      tracker.okrsStarted += 1;
    } else if (ev.type === "QuarterlyOkrCompleted") {
      tracker.okrsCompleted += 1;
    } else if (ev.type === "PostmortemPerkPicked") {
      tracker.postmortemPerksPicked += 1;
    } else if (ev.type === "BossCompleted" && ev.victory) {
      tracker.endlessBossesDefeated += 1;
    } else if (ev.type === "EscalationQueued") {
      tracker.escalationsQueued += 1;
    }
  }
}

function createEndlessTracker(): EndlessTracker {
  return {
    fillerTicketsShipped: 0,
    uniqueTemplates: new Set<string>(),
    incidentsTriggered: 0,
    incidentsResolved: 0,
    fixerIncidentsHandled: 0,
    tierCounts: { S: 0, A: 0, B: 0, C: 0 },
    okrsStarted: 0,
    okrsCompleted: 0,
    postmortemPerksPicked: 0,
    endlessBossesDefeated: 0,
    escalationsQueued: 0,
  };
}

function buildEndlessRunMetrics(
  seed: number,
  personality: BotPersonality,
  durationSec: number,
  tracker: EndlessTracker,
): EndlessRunMetrics {
  const nonSTier = tracker.tierCounts.A + tracker.tierCounts.B + tracker.tierCounts.C;
  const sTierSharePct =
    tracker.incidentsResolved > 0 ? (tracker.tierCounts.S / tracker.incidentsResolved) * 100 : 0;
  return {
    seed,
    personality,
    durationSec,
    fillerTicketsShipped: tracker.fillerTicketsShipped,
    uniqueFillerTemplates: tracker.uniqueTemplates.size,
    fillerTemplateIds: [...tracker.uniqueTemplates].sort(),
    incidentsTriggered: tracker.incidentsTriggered,
    incidentsResolved: tracker.incidentsResolved,
    fixerIncidentsHandled: tracker.fixerIncidentsHandled,
    resolutionTierCounts: tracker.tierCounts,
    sTierSharePct,
    nonSTierResolutionCount: nonSTier,
    okrsStarted: tracker.okrsStarted,
    okrsCompleted: tracker.okrsCompleted,
    postmortemPerksPicked: tracker.postmortemPerksPicked,
    endlessBossesDefeated: tracker.endlessBossesDefeated,
    escalationsPerMin: tracker.escalationsQueued / (durationSec / 60),
  };
}

/** Continues a finished campaign state into 10 minutes of active Endless Org play. */
export function runEndlessFromFinalState(
  seed: number,
  finalState: GameState,
  mem: CampaignBotMemory,
  profileKey: keyof typeof CAMPAIGN_PROFILES = "yolo",
  windowSec = ENDLESS_WINDOW_SEC,
  dtSec = CAMPAIGN_TICK_DT_SEC,
): EndlessRunMetrics {
  const profile = CAMPAIGN_PROFILES[profileKey];
  const entered = step(finalState, { type: "EnterEndlessMode" });
  let state = entered.state;
  const tracker = createEndlessTracker();
  recordEndlessEvents(tracker, entered.events);

  const startSec = state.clock.elapsedSec;
  const endSec = startSec + windowSec;
  const tickCmd = { type: "Tick", dt: seconds(dtSec) } as const;

  while (state.clock.elapsedSec < endSec) {
    for (let burst = 0; burst < MAX_COMMANDS_PER_TICK; burst += 1) {
      const cmd = decideCampaignCommand(state, mem, profile.config, profile.extras);
      if (cmd === null) break;
      const res = step(state, cmd);
      state = res.state;
      recordEndlessEvents(tracker, res.events);
    }
    const tickRes = step(state, tickCmd);
    state = tickRes.state;
    recordEndlessEvents(tracker, tickRes.events);
  }
  return buildEndlessRunMetrics(
    seed,
    profile.config.personality,
    Math.max(1, state.clock.elapsedSec - startSec),
    tracker,
  );
}

/** Runs a full campaign to ending, enters Endless mode, and simulates 10 minutes of Endless play. */
export function runSingleEndlessSimulation(
  seed: number,
  profileKey: keyof typeof CAMPAIGN_PROFILES = "yolo",
  windowSec = ENDLESS_WINDOW_SEC,
  dtSec = CAMPAIGN_TICK_DT_SEC,
): EndlessRunMetrics {
  const profile = CAMPAIGN_PROFILES[profileKey];
  const finished = runSingleCampaignWithFinalState(seed, profile.config, profile.extras, { dtSec });
  return runEndlessFromFinalState(
    seed,
    finished.finalState,
    finished.mem,
    profileKey,
    windowSec,
    dtSec,
  );
}

function aggregateEndlessRuns(
  variant: string,
  seeds: readonly number[],
  windowSec: number,
  runs: readonly EndlessRunMetrics[],
  startedMs: number,
): EndlessSuiteResult {
  const totalResolutions = runs.reduce((acc, r) => acc + r.incidentsResolved, 0);
  const totalNonSTierResolutions = runs.reduce((acc, r) => acc + r.nonSTierResolutionCount, 0);
  return {
    variant,
    seeds,
    windowSec,
    runs,
    uniqueFillerTemplates: summarize(runs.map((r) => r.uniqueFillerTemplates)),
    fillerTicketsShipped: summarize(runs.map((r) => r.fillerTicketsShipped)),
    incidentsResolved: summarize(runs.map((r) => r.incidentsResolved)),
    sTierSharePct: summarize(runs.map((r) => (r.incidentsResolved > 0 ? r.sTierSharePct : null))),
    totalResolutions,
    totalNonSTierResolutions,
    allSeedsMetVariety: runs.every((r) => r.uniqueFillerTemplates >= 8),
    runtimeMs: Date.now() - startedMs,
  };
}

/** Runs the 10-minute Endless Org suite directly from already-finished campaign final states. */
export function runEndlessSuiteFromFinals(
  finals: readonly CampaignRunWithFinalState[],
  variant = "endless-v9",
  profileKey: keyof typeof CAMPAIGN_PROFILES = "yolo",
  windowSec = ENDLESS_WINDOW_SEC,
): EndlessSuiteResult {
  const startedMs = Date.now();
  const seeds = finals.map((item) => item.metrics.seed);
  const runs = finals.map((item) =>
    runEndlessFromFinalState(item.metrics.seed, item.finalState, item.mem, profileKey, windowSec),
  );
  return aggregateEndlessRuns(variant, seeds, windowSec, runs, startedMs);
}

/** Runs the standalone 10-minute Endless Org simulation across all seeds. */
export function runEndlessSuite(
  seeds: readonly number[] = DEFAULT_SIM_SEEDS,
  variant = "endless-v9",
  profileKey: keyof typeof CAMPAIGN_PROFILES = "yolo",
  windowSec = ENDLESS_WINDOW_SEC,
): EndlessSuiteResult {
  const startedMs = Date.now();
  const runs = seeds.map((seed) => runSingleEndlessSimulation(seed, profileKey, windowSec));
  return aggregateEndlessRuns(variant, seeds, windowSec, runs, startedMs);
}
