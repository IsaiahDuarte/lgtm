import type { Command } from "../../src/core/commands";
import { CORE_TUNING } from "../../src/core/content/events";
import type { ActNumber } from "../../src/core/domain-types";
import type { DomainEvent } from "../../src/core/events";
import { getTicketDef } from "../../src/core/progression/tickets";
import type { GameState } from "../../src/core/state";
import { hasAnyAffordableUpgrade } from "./bot-upgrades";
import { REQUIRED_CAMPAIGN_BOSS_IDS } from "./campaign-types";
import type {
  ActSliceMetrics,
  CampaignPersonalityExtras,
  CampaignRunMetrics,
} from "./campaign-types";
import { aggregateCampaignRuns } from "./stats-math";
import type { BotPersonality } from "./types";

export { aggregateCampaignRuns };

interface MutableActSlice {
  activeTimeSec: number;
  deadTimeSec: number;
  storyTicketsShipped: number;
  totalTicketsShipped: number;
  buysCount: number;
  currentDrySpellSec: number;
  maxDrySpellSec: number;
  incidentCount: number;
}

/** Mutable per-run telemetry accumulator for a Full V1 3-act campaign run. */
export interface CampaignMetricsTracker {
  readonly seed: number;
  readonly personality: BotPersonality;
  readonly slices: Record<ActNumber, MutableActSlice>;
  act1StoryCompleteSec: number | null;
  act1XpAtStoryComplete: number | null;
  act2StartSec: number | null;
  jobHopSec: number | null;
  layoffsTriggered: boolean;
  bossFailures: number;
  overallCurrentDrySpellSec: number;
  overallMaxDrySpellSec: number;
  totalBuys: number;
  totalIncidents: number;
  yoloUnlockAct2Sec: number | null;
  act3EscalationsQueued: number;
  act3EscalationsResolved: number;
  readonly modelUnlockTimesSec: Record<string, number>;
}

function emptySlice(): MutableActSlice {
  return {
    activeTimeSec: 0,
    deadTimeSec: 0,
    storyTicketsShipped: 0,
    totalTicketsShipped: 0,
    buysCount: 0,
    currentDrySpellSec: 0,
    maxDrySpellSec: 0,
    incidentCount: 0,
  };
}

/** Creates an empty 3-act campaign telemetry tracker for one seed + personality. */
export function createCampaignMetricsTracker(
  seed: number,
  personality: BotPersonality,
): CampaignMetricsTracker {
  return {
    seed,
    personality,
    slices: { 1: emptySlice(), 2: emptySlice(), 3: emptySlice() },
    act1StoryCompleteSec: null,
    act1XpAtStoryComplete: null,
    act2StartSec: null,
    jobHopSec: null,
    layoffsTriggered: false,
    bossFailures: 0,
    overallCurrentDrySpellSec: 0,
    overallMaxDrySpellSec: 0,
    totalBuys: 0,
    totalIncidents: 0,
    yoloUnlockAct2Sec: null,
    act3EscalationsQueued: 0,
    act3EscalationsResolved: 0,
    modelUnlockTimesSec: {},
  };
}

function recordTicketShipped(
  tracker: CampaignMetricsTracker,
  ticketId: string,
  act: ActNumber,
  after: GameState,
): void {
  const slice = tracker.slices[act];
  slice.totalTicketsShipped += 1;
  if (getTicketDef(ticketId).isFiller) return;
  slice.storyTicketsShipped += 1;
  if (
    act === 1 &&
    slice.storyTicketsShipped === CORE_TUNING.economy.act1CompletionTickets &&
    tracker.act1StoryCompleteSec === null
  ) {
    tracker.act1StoryCompleteSec = after.clock.elapsedSec;
    tracker.act1XpAtStoryComplete = after.currencies.xp;
  }
}

function recordCampaignEvent(
  tracker: CampaignMetricsTracker,
  event: DomainEvent,
  act: ActNumber,
  after: GameState,
): void {
  const slice = tracker.slices[act];
  const now = after.clock.elapsedSec;
  if (event.type === "UpgradePurchased") {
    slice.buysCount += 1;
    tracker.totalBuys += 1;
    if (event.upgradeId === "yolo_mode_unlock" && act === 2) tracker.yoloUnlockAct2Sec ??= now;
  } else if (event.type === "TicketShipped") {
    recordTicketShipped(tracker, event.ticketId, act, after);
  } else if (event.type === "IncidentTriggered") {
    slice.incidentCount += 1;
    tracker.totalIncidents += 1;
  } else if (event.type === "ActAdvanced" && event.to === 2) {
    tracker.act2StartSec ??= now;
  } else if (event.type === "JobHopCompleted") {
    tracker.jobHopSec ??= now;
  } else if (event.type === "LayoffsTriggered") {
    tracker.layoffsTriggered = true;
  } else if (event.type === "BossCompleted" && !event.victory) {
    tracker.bossFailures += 1;
  } else if (event.type === "ModelUnlocked") {
    tracker.modelUnlockTimesSec[event.modelId] ??= now;
  } else if (event.type === "EscalationQueued" && act === 3) {
    tracker.act3EscalationsQueued += 1;
  } else if (event.type === "EscalationResolved" && act === 3) {
    tracker.act3EscalationsResolved += 1;
  }
}

/** Updates 3-act campaign telemetry after applying a single Command through core.step(). */
export function recordCampaignStepMetrics(
  tracker: CampaignMetricsTracker,
  command: Command,
  before: GameState,
  after: GameState,
  events: readonly DomainEvent[],
): void {
  const actBefore = before.clock.act;
  for (const event of events) {
    recordCampaignEvent(tracker, event, actBefore, after);
  }
  if (command.type !== "Tick") return;

  const slice = tracker.slices[after.clock.act];
  const dtActive = Math.max(0, after.stats.activeTimeSec - before.stats.activeTimeSec);
  const dtDead = Math.max(0, after.stats.deadTimeSec - before.stats.deadTimeSec);
  slice.activeTimeSec += dtActive;
  slice.deadTimeSec += dtDead;

  if (after.clock.act !== before.clock.act) {
    tracker.overallCurrentDrySpellSec = 0;
  }
  if (hasAnyAffordableUpgrade(after)) {
    slice.currentDrySpellSec = 0;
    tracker.overallCurrentDrySpellSec = 0;
  } else {
    slice.currentDrySpellSec += command.dt;
    slice.maxDrySpellSec = Math.max(slice.maxDrySpellSec, slice.currentDrySpellSec);
    tracker.overallCurrentDrySpellSec += command.dt;
    tracker.overallMaxDrySpellSec = Math.max(
      tracker.overallMaxDrySpellSec,
      tracker.overallCurrentDrySpellSec,
    );
  }
}

function finalizeSlice(slice: MutableActSlice): ActSliceMetrics {
  const deadTimePct = slice.activeTimeSec > 0 ? (slice.deadTimeSec / slice.activeTimeSec) * 100 : 0;
  return {
    durationSec: slice.activeTimeSec,
    storyTicketsShipped: slice.storyTicketsShipped,
    totalTicketsShipped: slice.totalTicketsShipped,
    buysCount: slice.buysCount,
    maxDrySpellSec: slice.maxDrySpellSec,
    deadTimePct,
    incidentCount: slice.incidentCount,
  };
}

function extractCampaignTimings(
  tracker: CampaignMetricsTracker,
  state: GameState,
): Pick<
  CampaignRunMetrics,
  | "act1StoryCompleteSec"
  | "act1XpAtStoryComplete"
  | "act2StartSec"
  | "act2DurationSec"
  | "jobHopSec"
  | "act3DurationSec"
  | "totalCampaignSec"
  | "act1"
  | "act2"
  | "act3"
> {
  const totalCampaignSec = state.clock.elapsedSec;
  const act2DurationSec =
    tracker.act2StartSec !== null && tracker.jobHopSec !== null
      ? tracker.jobHopSec - tracker.act2StartSec
      : null;
  const act3DurationSec =
    tracker.jobHopSec !== null && state.ending !== null
      ? totalCampaignSec - tracker.jobHopSec
      : null;
  return {
    act1StoryCompleteSec: tracker.act1StoryCompleteSec,
    act1XpAtStoryComplete: tracker.act1XpAtStoryComplete,
    act2StartSec: tracker.act2StartSec,
    act2DurationSec,
    jobHopSec: tracker.jobHopSec,
    act3DurationSec,
    totalCampaignSec,
    act1: finalizeSlice(tracker.slices[1]),
    act2: finalizeSlice(tracker.slices[2]),
    act3: finalizeSlice(tracker.slices[3]),
  };
}

function extractCampaignOrgStats(
  tracker: CampaignMetricsTracker,
  state: GameState,
  act3DurationSec: number | null,
) {
  const act3Minutes = Math.max(1 / 60, (act3DurationSec ?? 0) / 60);
  const act3EscalationsPerMin =
    act3DurationSec !== null && act3DurationSec > 0
      ? tracker.act3EscalationsQueued / act3Minutes
      : 0;
  return {
    finalLifetimeArr: state.prestige.lifetimeArr,
    finalAchievementsCount: state.achievements.length,
    finalModelId: state.model.activeModelId,
    modelUnlockTimesSec: tracker.modelUnlockTimesSec,
    yoloHunksAccepted: state.stats.yoloHunksAccepted,
    yoloUnlockAct2Sec: tracker.yoloUnlockAct2Sec,
    act3EscalationsQueued: tracker.act3EscalationsQueued,
    act3EscalationsResolved: tracker.act3EscalationsResolved,
    act3EscalationsPerMin,
  };
}

/** Converts a completed campaign tracker + final GameState into immutable CampaignRunMetrics. */
export function finalizeCampaignRunMetrics(
  tracker: CampaignMetricsTracker,
  state: GameState,
  extras: CampaignPersonalityExtras,
): CampaignRunMetrics {
  const endingId = state.ending?.chosenEndingId ?? null;
  const activeTime = Math.max(1, state.stats.activeTimeSec);
  const allRequiredBossesDefeated = REQUIRED_CAMPAIGN_BOSS_IDS.every((id) =>
    state.defeatedBossIds.includes(id),
  );
  const timings = extractCampaignTimings(tracker, state);
  return {
    ...timings,
    ...extractCampaignOrgStats(tracker, state, timings.act3DurationSec),
    seed: tracker.seed,
    personality: tracker.personality,
    completedCampaign: endingId !== null,
    reachedAct2: tracker.act2StartSec !== null,
    layoffsTriggered: tracker.layoffsTriggered,
    jobHopped: tracker.jobHopSec !== null,
    reachedAct3: state.clock.act === 3,
    endingId,
    expectedEndingMatched: endingId === extras.expectedEndingId,
    defeatedBossIds: state.defeatedBossIds,
    allRequiredBossesDefeated,
    bossFailures: tracker.bossFailures,
    overallDeadTimePct: (state.stats.deadTimeSec / activeTime) * 100,
    overallMaxDrySpellSec: tracker.overallMaxDrySpellSec,
    totalBuys: tracker.totalBuys,
    totalIncidents: tracker.totalIncidents,
  };
}
