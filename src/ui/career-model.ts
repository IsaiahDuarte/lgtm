/**
 * Pure, DOM-free presentation models for the Career Modal (`career-modal.ts`):
 * 5 visual Badge shelves with live progress and Endings overview cards.
 */
import { assertNever } from "../core/assert";
import { V1_ACHIEVEMENTS } from "../core/content/act23/achievements";
import { ACT_BOSSES, GAME_ENDINGS } from "../core/content/act23/bosses-endings";
import type {
  AchievementCategory,
  AchievementCondition,
  AchievementDef,
} from "../core/content/act23/schemas-act23";
import { ALL_MODELS, ALL_UPGRADES } from "../core/content/catalog";
import type { ActNumber, GameEndingId } from "../core/domain-types";
import { getAvailableBossIds } from "../core/selectors/selectors";
import type { GameState } from "../core/state";
import { BADGE_SHELVES, getBadgeMeta } from "./badge-icons";
import { formatDollars, formatNumber } from "./format";
import { THE_PR_ID } from "./takeover-model";

const PRACTICE_UPGRADE_IDS: readonly string[] = ALL_UPGRADES.filter(
  (upg) => upg.category === "practices",
).map((upg) => upg.id);

const PERCENT = 100;

export interface BadgeProgress {
  readonly current: number;
  readonly target: number;
  readonly ratio: number;
  readonly text: string;
}

export interface BadgeTileModel {
  readonly id: string;
  readonly act: ActNumber;
  readonly category: AchievementCategory;
  readonly title: string;
  readonly description: string;
  readonly tip: string;
  readonly iconId: string;
  readonly unlocked: boolean;
  readonly isSecret: boolean;
  readonly isMasked: boolean;
  readonly isNew: boolean;
  readonly progress: BadgeProgress;
}

export interface BadgeShelfModel {
  readonly category: AchievementCategory;
  readonly label: string;
  readonly iconId: string;
  readonly unlockedCount: number;
  readonly totalCount: number;
  readonly badges: readonly BadgeTileModel[];
}

export interface BadgesOverview {
  readonly unlockedCount: number;
  readonly totalCount: number;
  readonly pct: number;
  readonly summaryText: string;
  readonly shelves: readonly BadgeShelfModel[];
}

const REACH_FINALE_HINT = "Reach Act 3's final PR to unlock this ending."; // before any ending
export interface EndingCardModel {
  readonly id: GameEndingId;
  readonly title: string;
  readonly badgeLabel: string;
  readonly tagline: string;
  readonly summary: string;
  readonly unlocked: boolean;
  readonly isCurrent: boolean;
  readonly lockedHint: string;
}

export interface EndingsOverview {
  readonly cards: readonly EndingCardModel[];
  readonly unlockedCount: number;
  readonly totalCount: number;
  readonly endlessUnlocked: boolean;
  readonly endlessActive: boolean;
  readonly canReplayPr: boolean;
}

function progressPair(current: number, target: number, dollarsMode = false): BadgeProgress {
  const safeTarget = Math.max(1, target);
  const clamped = Math.max(0, Math.min(safeTarget, current));
  const fmt = dollarsMode ? formatDollars : formatNumber;
  return {
    current: clamped,
    target: safeTarget,
    ratio: clamped / safeTarget,
    text: `${fmt(clamped)}/${fmt(safeTarget)}`,
  };
}

type LoopCond = Extract<
  AchievementCondition,
  | {
      readonly kind:
        "tickets_shipped" | "buggy_pr_shipped_unreviewed" | "hunks_lgtmed" | "lgtm_streak";
    }
  | {
      readonly kind:
        "bugs_caught_review" | "eagle_eye_streak" | "zero_bug_sprint" | "incidents_survived";
    }
  | { readonly kind: "incident_tier_achieved" | "friday_deploys_shipped" | "yolo_hunks_accepted" }
  | { readonly kind: "rm_rf_survived" | "leaked_key_rotated" | "merge_conflicts_resolved" }
>;

type MetaCond = Exclude<AchievementCondition, LoopCond>;

function loopProgress(state: GameState, cond: LoopCond): BadgeProgress {
  const s = state.stats;
  switch (cond.kind) {
    case "tickets_shipped":
      return progressPair(Math.max(s.ticketsShipped, s.careerTicketsShipped), cond.count);
    case "buggy_pr_shipped_unreviewed":
      return progressPair(s.buggyPrsShippedUnreviewed, cond.count);
    case "hunks_lgtmed":
      return progressPair(s.hunksLgtmed, cond.count);
    case "lgtm_streak":
      return progressPair(s.maxLgtmStreak, cond.count);
    case "bugs_caught_review":
      return progressPair(s.bugsCaughtByReview, cond.count);
    case "eagle_eye_streak":
      return progressPair(s.maxEagleEyeStreak, cond.count);
    case "zero_bug_sprint":
      return progressPair(s.maxCleanShipStreak, cond.ticketsInRow);
    case "incidents_survived":
      return progressPair(s.incidentsSurvived, cond.count);
    case "incident_tier_achieved":
      return progressPair(s.achievedIncidentTiers.includes(cond.tier) ? 1 : 0, 1);
    case "friday_deploys_shipped":
      return progressPair(s.fridayDeploysShipped, cond.count);
    case "yolo_hunks_accepted":
      return progressPair(s.yoloHunksAccepted, cond.count);
    case "rm_rf_survived":
      return progressPair(s.rmRfSurvived, cond.count);
    case "leaked_key_rotated":
      return progressPair(s.leakedKeysRotated, cond.count);
    case "merge_conflicts_resolved":
      return progressPair(s.mergeConflictsResolved, cond.count);
    default:
      return assertNever(cond);
  }
}

const ownedModels = (s: GameState): number =>
  ALL_MODELS.filter((m) => s.model.unlockedModelIds.includes(m.id)).length;
const ownedPractices = (s: GameState): number =>
  PRACTICE_UPGRADE_IDS.filter((id) => (s.upgrades.practices[id] ?? 0) >= 1).length;
const clearedBosses = (s: GameState): number =>
  ACT_BOSSES.filter((b) => s.defeatedBossIds.includes(b.id)).length;

function metaProgress(state: GameState, cond: MetaCond): BadgeProgress {
  const s = state.stats;
  switch (cond.kind) {
    case "all_models_unlocked":
      return progressPair(ownedModels(state), ALL_MODELS.length);
    case "all_practices_unlocked":
      return progressPair(ownedPractices(state), PRACTICE_UPGRADE_IDS.length);
    case "all_bosses_defeated":
      return progressPair(clearedBosses(state), ACT_BOSSES.length);
    case "swarm_max_lanes_active":
      return progressPair(state.swarmLaneCount, cond.lanes);
    case "job_hop_completed":
      return progressPair(state.prestige.hops, cond.count);
    case "flow_triggered":
      return progressPair(s.flowStatesTriggered, cond.count);
    case "golden_prompt_tapped":
      return progressPair(s.goldenPromptsTapped, cond.count);
    case "offline_catchup_claimed":
      return progressPair(s.offlineCatchupsClaimed, cond.count);
    case "cat_walked_keyboard":
      return progressPair(s.catWalkedKeyboard, cond.count);
    case "lifetime_arr_reached":
      return progressPair(state.prestige.lifetimeArr, cond.amount, true);
    case "users_reached":
      return progressPair(state.product.users, cond.count);
    case "the_pr_opened":
      return progressPair(s.thePrOpened ? 1 : 0, 1);
    case "ending_reached":
      return progressPair(state.ending?.unlockedEndingIds.includes(cond.endingId) ? 1 : 0, 1);
    case "both_endings_reached":
      return progressPair(state.ending?.unlockedEndingIds.length ?? 0, GAME_ENDINGS.length);
    default:
      return assertNever(cond);
  }
}

function isLoopCond(cond: AchievementCondition): cond is LoopCond {
  return (
    cond.kind === "tickets_shipped" ||
    cond.kind === "buggy_pr_shipped_unreviewed" ||
    cond.kind === "hunks_lgtmed" ||
    cond.kind === "lgtm_streak" ||
    cond.kind === "bugs_caught_review" ||
    cond.kind === "eagle_eye_streak" ||
    cond.kind === "zero_bug_sprint" ||
    cond.kind === "incidents_survived" ||
    cond.kind === "incident_tier_achieved" ||
    cond.kind === "friday_deploys_shipped" ||
    cond.kind === "yolo_hunks_accepted" ||
    cond.kind === "rm_rf_survived" ||
    cond.kind === "leaked_key_rotated" ||
    cond.kind === "merge_conflicts_resolved"
  );
}

/** Computes live clamped progress toward an achievement condition. */
export function computeBadgeProgress(
  state: GameState,
  cond: AchievementCondition,
  unlocked = false,
): BadgeProgress {
  const base = isLoopCond(cond) ? loopProgress(state, cond) : metaProgress(state, cond);
  return unlocked ? { ...base, current: base.target, ratio: 1 } : base;
}

function buildBadgeTile(
  def: AchievementDef,
  state: GameState,
  owned: ReadonlySet<string>,
  unseen: ReadonlySet<string>,
): BadgeTileModel {
  const unlocked = owned.has(def.id);
  const isMasked = def.isSecret && !unlocked;
  const meta = getBadgeMeta(def.id);
  return {
    id: def.id,
    act: def.act,
    category: def.category,
    iconId: meta.iconId,
    title: isMasked ? "Secret badge" : def.title,
    description: isMasked ? "Keep playing to uncover this hidden milestone." : def.description,
    tip: isMasked ? "Hidden requirement — experiment with chaos and edge cases." : meta.tip,
    unlocked,
    isSecret: def.isSecret,
    isMasked,
    isNew: unlocked && unseen.has(def.id),
    progress: computeBadgeProgress(state, def.condition, unlocked),
  };
}

/** Builds the 5 visual badge shelves and overall completion summary. */
export function buildBadgesOverview(
  state: GameState,
  unseenIds: ReadonlySet<string> = new Set(),
): BadgesOverview {
  const owned = new Set(state.achievements);
  const shelves: BadgeShelfModel[] = BADGE_SHELVES.map((meta) => {
    const badges = V1_ACHIEVEMENTS.filter((a) => a.category === meta.category).map((def) =>
      buildBadgeTile(def, state, owned, unseenIds),
    );
    return {
      ...meta,
      badges,
      totalCount: badges.length,
      unlockedCount: badges.filter((b) => b.unlocked).length,
    };
  });
  const totalCount = V1_ACHIEVEMENTS.length;
  const unlockedCount = shelves.reduce((sum, shelf) => sum + shelf.unlockedCount, 0);
  const pct = Math.round((unlockedCount / totalCount) * PERCENT);
  return {
    unlockedCount,
    totalCount,
    pct,
    shelves,
    summaryText: `${String(unlockedCount)} / ${String(totalCount)} badges · ${String(pct)}%`,
  };
}

/** Builds Endings cards and Endless Mode / Replay controls state. */
export function buildEndingsOverview(state: GameState): EndingsOverview {
  const seen = state.ending?.unlockedEndingIds ?? [];
  const lockedHint = seen.length > 0 ? "Play again & choose the other path" : REACH_FINALE_HINT;
  const cards: EndingCardModel[] = GAME_ENDINGS.map((def) => ({
    id: def.id,
    title: def.title,
    tagline: def.tagline,
    summary: def.summary,
    badgeLabel: def.id === "ending_review_true" ? "True Ending" : "LGTM Chaos",
    unlocked: seen.includes(def.id),
    isCurrent: state.ending?.chosenEndingId === def.id,
    lockedHint,
  }));
  return {
    cards,
    unlockedCount: seen.length,
    totalCount: GAME_ENDINGS.length,
    endlessUnlocked: state.ending?.endlessUnlocked === true,
    endlessActive: state.ending?.endlessActive === true,
    canReplayPr:
      seen.length < GAME_ENDINGS.length && getAvailableBossIds(state).includes(THE_PR_ID),
  };
}
