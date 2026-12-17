import { assertNever } from "../assert";
import { V1_ACHIEVEMENTS } from "../content/act23/achievements";
import { ACT_BOSSES, GAME_ENDINGS } from "../content/act23/bosses-endings";
import type { AchievementCondition } from "../content/act23/schemas-act23";
import { ALL_MODELS, ALL_UPGRADES } from "../content/catalog";
import type { DomainEvent } from "../events";
import type { GameState } from "../state";
import type { StepResult } from "../step-result";

const PRACTICE_UPGRADE_IDS: readonly string[] = ALL_UPGRADES.filter(
  (upg) => upg.category === "practices",
).map((upg) => upg.id);

type LoopCondition = Extract<
  AchievementCondition,
  | { readonly kind: "tickets_shipped" }
  | { readonly kind: "buggy_pr_shipped_unreviewed" }
  | { readonly kind: "hunks_lgtmed" }
  | { readonly kind: "lgtm_streak" }
  | { readonly kind: "bugs_caught_review" }
  | { readonly kind: "eagle_eye_streak" }
  | { readonly kind: "zero_bug_sprint" }
  | { readonly kind: "incidents_survived" }
  | { readonly kind: "incident_tier_achieved" }
  | { readonly kind: "friday_deploys_shipped" }
  | { readonly kind: "yolo_hunks_accepted" }
  | { readonly kind: "rm_rf_survived" }
  | { readonly kind: "leaked_key_rotated" }
  | { readonly kind: "merge_conflicts_resolved" }
>;

type MetaCondition = Exclude<AchievementCondition, LoopCondition>;

function isLoopConditionMet(state: GameState, condition: LoopCondition): boolean {
  const s = state.stats;
  switch (condition.kind) {
    case "tickets_shipped":
      return Math.max(s.ticketsShipped, s.careerTicketsShipped) >= condition.count;
    case "buggy_pr_shipped_unreviewed":
      return s.buggyPrsShippedUnreviewed >= condition.count;
    case "hunks_lgtmed":
      return s.hunksLgtmed >= condition.count;
    case "lgtm_streak":
      return s.maxLgtmStreak >= condition.count;
    case "bugs_caught_review":
      return s.bugsCaughtByReview >= condition.count;
    case "eagle_eye_streak":
      return s.maxEagleEyeStreak >= condition.count;
    case "zero_bug_sprint":
      return s.maxCleanShipStreak >= condition.ticketsInRow;
    case "incidents_survived":
      return s.incidentsSurvived >= condition.count;
    case "incident_tier_achieved":
      return s.achievedIncidentTiers.includes(condition.tier);
    case "friday_deploys_shipped":
      return s.fridayDeploysShipped >= condition.count;
    case "yolo_hunks_accepted":
      return s.yoloHunksAccepted >= condition.count;
    case "rm_rf_survived":
      return s.rmRfSurvived >= condition.count;
    case "leaked_key_rotated":
      return s.leakedKeysRotated >= condition.count;
    case "merge_conflicts_resolved":
      return s.mergeConflictsResolved >= condition.count;
    default:
      return assertNever(condition);
  }
}

function isMetaConditionMet(state: GameState, condition: MetaCondition): boolean {
  const s = state.stats;
  switch (condition.kind) {
    case "all_models_unlocked":
      return ALL_MODELS.every((m) => state.model.unlockedModelIds.includes(m.id));
    case "all_practices_unlocked":
      return PRACTICE_UPGRADE_IDS.every((id) => (state.upgrades.practices[id] ?? 0) >= 1);
    case "all_bosses_defeated":
      return ACT_BOSSES.every((b) => state.defeatedBossIds.includes(b.id));
    case "swarm_max_lanes_active":
      return state.swarmLaneCount >= condition.lanes;
    case "job_hop_completed":
      return state.prestige.hops >= condition.count;
    case "flow_triggered":
      return s.flowStatesTriggered >= condition.count;
    case "golden_prompt_tapped":
      return s.goldenPromptsTapped >= condition.count;
    case "offline_catchup_claimed":
      return s.offlineCatchupsClaimed >= condition.count;
    case "cat_walked_keyboard":
      return s.catWalkedKeyboard >= condition.count;
    case "lifetime_arr_reached":
      return state.prestige.lifetimeArr >= condition.amount;
    case "users_reached":
      return state.product.users >= condition.count;
    case "the_pr_opened":
      return s.thePrOpened;
    case "ending_reached":
      return state.ending?.unlockedEndingIds.includes(condition.endingId) === true;
    case "both_endings_reached":
      return (
        state.ending !== null &&
        GAME_ENDINGS.every((e) => state.ending?.unlockedEndingIds.includes(e.id) === true)
      );
    default:
      return assertNever(condition);
  }
}

/** Purely evaluates any of the 28 typed V1 achievement condition variants against GameState. */
export function isAchievementConditionMet(
  state: GameState,
  condition: AchievementCondition,
): boolean {
  switch (condition.kind) {
    case "tickets_shipped":
    case "buggy_pr_shipped_unreviewed":
    case "hunks_lgtmed":
    case "lgtm_streak":
    case "bugs_caught_review":
    case "eagle_eye_streak":
    case "zero_bug_sprint":
    case "incidents_survived":
    case "incident_tier_achieved":
    case "friday_deploys_shipped":
    case "yolo_hunks_accepted":
    case "rm_rf_survived":
    case "leaked_key_rotated":
    case "merge_conflicts_resolved":
      return isLoopConditionMet(state, condition);
    case "all_models_unlocked":
    case "all_practices_unlocked":
    case "all_bosses_defeated":
    case "swarm_max_lanes_active":
    case "job_hop_completed":
    case "flow_triggered":
    case "golden_prompt_tapped":
    case "offline_catchup_claimed":
    case "cat_walked_keyboard":
    case "lifetime_arr_reached":
    case "users_reached":
    case "the_pr_opened":
    case "ending_reached":
    case "both_endings_reached":
      return isMetaConditionMet(state, condition);
    default:
      return assertNever(condition);
  }
}

/** Checks all 30 V1 achievements, appends newly unlocked IDs, and emits AchievementUnlocked events. */
export function evaluateAchievements(state: GameState): StepResult {
  const newlyUnlocked: string[] = [];
  const events: DomainEvent[] = [];
  for (const achievement of V1_ACHIEVEMENTS) {
    if (state.achievements.includes(achievement.id)) continue;
    if (!isAchievementConditionMet(state, achievement.condition)) continue;
    newlyUnlocked.push(achievement.id);
    events.push({ type: "AchievementUnlocked", achievementId: achievement.id });
  }
  if (newlyUnlocked.length === 0) return { state, events: [] };
  return {
    state: { ...state, achievements: [...state.achievements, ...newlyUnlocked] },
    events,
  };
}
