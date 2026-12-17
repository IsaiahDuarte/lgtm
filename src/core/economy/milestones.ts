import { assertNever } from "../assert";
import { ACT1_MILESTONE_COPY } from "../content/copy";
import { CORE_TUNING } from "../content/events";
import { ACT1_MILESTONES } from "../content/milestones";
import type { MilestoneCondition } from "../content/schemas";
import type { DomainEvent } from "../events";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import type { StepResult } from "../step-result";
import { addDollars } from "../units";

const PERF_REVIEW_BEAT_ID = "perf_review_act1_triggered";

function totalUpgradesBought(state: GameState): number {
  let count = 0;
  for (const level of Object.values(state.upgrades.tools)) {
    count += level ?? 0;
  }
  for (const level of Object.values(state.upgrades.skills)) {
    count += level ?? 0;
  }
  for (const level of Object.values(state.upgrades.practices)) {
    count += level ?? 0;
  }
  return count;
}

/** Evaluates whether a single milestone condition is currently satisfied by state. */
export function isMilestoneConditionMet(state: GameState, condition: MilestoneCondition): boolean {
  switch (condition.kind) {
    case "tickets_shipped":
      return state.stats.ticketsShipped >= condition.count;
    case "commits_landed":
      return state.stats.commitsLanded >= condition.count;
    case "hunks_accepted":
      return state.stats.hunksAccepted >= condition.count;
    case "bugs_caught_review":
      return state.stats.bugsCaughtByReview >= condition.count;
    case "bugs_caught_ci":
      return state.stats.bugsCaughtByCi >= condition.count;
    case "incidents_survived":
      return state.stats.incidentsSurvived >= condition.count;
    case "prs_merged":
      return state.stats.prsMerged >= condition.count;
    case "upgrades_bought":
      return totalUpgradesBought(state) >= condition.count;
    case "model_unlocked":
      return state.model.unlockedModelIds.includes(condition.modelId);
    case "flow_triggered":
      return state.stats.flowStatesTriggered >= condition.count;
    case "golden_prompt_tapped":
      return state.stats.goldenPromptsTapped >= condition.count;
    case "users_reached":
      return state.product.users >= condition.count;
    default:
      return assertNever(condition);
  }
}

function maybeTriggerPerfReview(state: GameState): StepResult {
  if (
    state.stats.ticketsShipped < CORE_TUNING.economy.act1CompletionTickets ||
    state.story.firedBeatIds.includes(PERF_REVIEW_BEAT_ID)
  ) {
    return { state, events: [] };
  }
  const marked: GameState = {
    ...state,
    story: {
      ...state.story,
      firedBeatIds: [...state.story.firedBeatIds, PERF_REVIEW_BEAT_ID],
    },
  };
  return triggerSquawk(
    marked,
    { kind: "perf_review_act1" },
    {
      ticketsShipped: marked.stats.ticketsShipped,
      incidentsSurvived: marked.stats.incidentsSurvived,
      bugsCaught: marked.stats.bugsCaughtByReview + marked.stats.bugsCaughtByCi,
    },
  );
}

/** Evaluates all unachieved Act 1 milestones, paying starter $ rewards and emitting Squawk lines. */
export function checkMilestones(state: GameState): StepResult {
  let current = state;
  const events: DomainEvent[] = [];

  for (const milestone of ACT1_MILESTONES) {
    if (current.stats.achievedMilestones.includes(milestone.id)) continue;
    if (!isMilestoneConditionMet(current, milestone.condition)) continue;

    current = {
      ...current,
      currencies: {
        ...current.currencies,
        dollars: addDollars(current.currencies.dollars, milestone.rewardDollars),
      },
      stats: {
        ...current.stats,
        achievedMilestones: [...current.stats.achievedMilestones, milestone.id],
      },
    };
    events.push({
      type: "MilestoneAchieved",
      milestoneId: milestone.id,
      rewardDollars: milestone.rewardDollars,
    });

    const copy = ACT1_MILESTONE_COPY[milestone.id];
    const sq = triggerSquawk(
      current,
      { kind: "milestone", milestoneId: milestone.id },
      { milestoneTitle: copy.title, reward: milestone.rewardDollars },
    );
    current = sq.state;
    events.push(...sq.events);
  }

  const perf = maybeTriggerPerfReview(current);
  return { state: perf.state, events: [...events, ...perf.events] };
}
