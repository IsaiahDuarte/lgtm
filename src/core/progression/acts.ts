import { JOB_HOP_PERKS } from "../content/act23/bosses-endings";
import { ACT23_TUNING } from "../content/act23/tuning-act23";
import { getStoryTicketsForAct } from "../content/catalog";
import { DOPAMINE_TUNING } from "../content/dopamine-tuning";
import { CORE_TUNING } from "../content/events";
import type { ActNumber, JobHopOfferState } from "../domain-types";
import type { DomainEvent } from "../events";
import { effectiveCareerXp } from "../formulas-v1";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { hunkCount } from "../units";
import { getFirstStoryTicketForAct, makeFillerTicketId } from "./tickets";

const THEO_MAIN_BEAT_ID = "act3_theo_main";

/** Counts unique non-filler story tickets shipped for a specific act. */
export function countStoryTicketsShippedInAct(state: GameState, act: ActNumber): number {
  const storyIds = new Set(getStoryTicketsForAct(act).map((ticket) => ticket.id));
  const shipped = new Set<string>();
  for (const id of state.sprint.shippedTicketIds) {
    if (storyIds.has(id)) shipped.add(id);
  }
  return shipped.size;
}

/** Counts Act 2 story tickets plus capped Layoff Blitz filler tickets toward the Act 2 Job Hop gate. */
export function countAct2GateTicketsShipped(state: GameState): number {
  const blitzCredit = Math.min(
    DOPAMINE_TUNING.layoffBlitz.maxGateTickets,
    state.story.layoffBlitzTicketsShipped,
  );
  return countStoryTicketsShippedInAct(state, 2) + blitzCredit;
}
/** Returns true when Act 1 completion tickets and promotion XP threshold are both met. */
export function canPromoteToAct2(state: GameState): boolean {
  if (state.clock.act !== 1) return false;
  return (
    countStoryTicketsShippedInAct(state, 1) >= CORE_TUNING.economy.act1CompletionTickets &&
    effectiveCareerXp(state) >= CORE_TUNING.economy.act1PromotionXpRequired
  );
}

function buildAct2Sprint(state: GameState): GameState["sprint"] {
  const act2StoryTickets = getStoryTicketsForAct(2);
  const firstAct2 = getFirstStoryTicketForAct(2);
  return {
    ...state.sprint,
    activeTicketId: firstAct2.id,
    hunksCommittedInTicket: hunkCount(0),
    hunksRequiredForTicket: firstAct2.hunksRequired,
    backlogOrder: act2StoryTickets.map((ticket) => ticket.id),
    backlogIndex: 0,
  };
}

function buildAct2Editor(comboCount: number): GameState["editor"] {
  return {
    hunks: [],
    hunksAcceptedSinceLastCommit: hunkCount(0),
    commitsSinceLastPr: 0,
    pendingPrBugs: [],
    pendingPrCommitHashes: [],
    pendingPrBlocks: [],
    comboCount,
  };
}

function performAct1ToAct2Promotion(state: GameState): StepResult {
  const promoted: GameState = {
    ...state,
    clock: { ...state.clock, act: 2, careerLevel: "mid" },
    sprint: buildAct2Sprint(state),
    editor: buildAct2Editor(state.editor.comboCount),
    tutorial: state.tutorial.introCompleted
      ? state.tutorial
      : { ...state.tutorial, introCompleted: true },
    stats: {
      ...state.stats,
      act1ClearSec: state.stats.act1ClearSec ?? state.clock.elapsedSec,
    },
  };
  const actEvent: DomainEvent = {
    type: "ActAdvanced",
    from: 1,
    to: 2,
    careerLevel: "mid",
  };
  const aiFirstSq = mergeResult(
    [actEvent],
    triggerSquawk(promoted, { kind: "ai_first_initiative" }),
  );
  return mergeResult(
    aiFirstSq.events,
    triggerSquawk(
      aiFirstSq.state,
      { kind: "act_start", act: 2 },
      { ticketsShipped: aiFirstSq.state.stats.ticketsShipped },
    ),
  );
}

/** Explicit command promoting Junior (Act 1) -> Mid (Act 2) once Act 1 tickets and XP are met. */
export function advanceToAct2(state: GameState): StepResult {
  if (state.clock.act !== 1) {
    return reject(state, "AdvanceToAct2", "invalid_state");
  }
  if (!canPromoteToAct2(state)) {
    return reject(state, "AdvanceToAct2", "locked");
  }
  return performAct1ToAct2Promotion(state);
}

/** Automatically promotes Act 1 -> Act 2 once all 20 Act 1 story tickets and XP are reached. */
export function maybePromoteAct1ToAct2(state: GameState): StepResult {
  if (!canPromoteToAct2(state)) return { state, events: [] };
  return performAct1ToAct2Promotion(state);
}

function doubleRemainingBacklog(state: GameState): readonly string[] {
  const insertAt = state.sprint.backlogIndex + 1;
  const remainingCount = Math.max(1, state.sprint.backlogOrder.length - insertAt);
  const insertCount = Math.min(ACT23_TUNING.progression.maxLayoffBacklogInsert, remainingCount);
  const extras: string[] = [];
  for (let i = 0; i < insertCount; i += 1) {
    extras.push(makeFillerTicketId(state.sprint.backlogOrder.length + i + 1, 2));
  }
  return [
    ...state.sprint.backlogOrder.slice(0, insertAt),
    ...extras,
    ...state.sprint.backlogOrder.slice(insertAt),
  ];
}

function maybeTriggerAct2Layoffs(state: GameState): StepResult {
  if (state.clock.act !== 2 || state.story.layoffsOccurred) {
    return { state, events: [] };
  }
  if (countStoryTicketsShippedInAct(state, 2) < ACT23_TUNING.progression.act2LayoffsTicketCount) {
    return { state, events: [] };
  }
  const blitz = DOPAMINE_TUNING.layoffBlitz;
  const marked: GameState = {
    ...state,
    sprint: { ...state.sprint, backlogOrder: doubleRemainingBacklog(state) },
    events: { ...state.events, layoffBlitzRemainingSec: blitz.durationSec },
    story: { ...state.story, layoffsOccurred: true },
  };
  const layoffSq = triggerSquawk(marked, { kind: "layoffs_event" });
  return {
    state: layoffSq.state,
    events: [
      { type: "LayoffsTriggered" },
      {
        type: "LayoffBlitzStarted",
        durationSec: blitz.durationSec,
        cashMultiplier: blitz.cashMultiplier,
      },
      ...layoffSq.events,
    ],
  };
}

function maybeTriggerAct2JobHopOffer(state: GameState): StepResult {
  if (state.clock.act !== 2 || state.jobHopOffer !== null) {
    return { state, events: [] };
  }
  if (countAct2GateTicketsShipped(state) < ACT23_TUNING.progression.act2CompletionTickets) {
    return { state, events: [] };
  }
  const offer: JobHopOfferState = {
    fromAct: 2,
    toAct: 3,
    perkChoices: JOB_HOP_PERKS.map((perk) => perk.id),
    offeredAtSec: state.clock.elapsedSec,
  };
  const withOffer: GameState = { ...state, jobHopOffer: offer };
  const offerEvent: DomainEvent = { type: "JobHopOffered", fromAct: 2, toAct: 3 };
  const priyaSq = mergeResult([offerEvent], triggerSquawk(withOffer, { kind: "priya_quits" }));
  return mergeResult(priyaSq.events, triggerSquawk(priyaSq.state, { kind: "job_hop_offer" }));
}

function maybeTriggerAct3StoryBeats(state: GameState): StepResult {
  if (state.clock.act !== 3 || state.story.firedBeatIds.includes(THEO_MAIN_BEAT_ID)) {
    return { state, events: [] };
  }
  if (countStoryTicketsShippedInAct(state, 3) < ACT23_TUNING.progression.act3TheoBeatTicketCount) {
    return { state, events: [] };
  }
  return triggerSquawk(state, { kind: "theo_vibe_coding" });
}

/** Evaluates Act 1 -> 2 promotion, Act 2 layoffs/job-hop offer, and Act 3 story milestones. */
export function checkActProgression(state: GameState): StepResult {
  const act1Res = maybePromoteAct1ToAct2(state);
  const layoffRes = mergeResult(act1Res.events, maybeTriggerAct2Layoffs(act1Res.state));
  const offerRes = mergeResult(layoffRes.events, maybeTriggerAct2JobHopOffer(layoffRes.state));
  return mergeResult(offerRes.events, maybeTriggerAct3StoryBeats(offerRes.state));
}
