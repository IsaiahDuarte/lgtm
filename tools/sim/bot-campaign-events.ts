import type { Command } from "../../src/core/commands";
import type { ActiveBossState, MergeConflictSide } from "../../src/core/domain-types";
import { hasUpgradeEffect, sumUpgradeEffect } from "../../src/core/formulas";
import { canPromoteToAct2 } from "../../src/core/progression/acts";
import type { GameState } from "../../src/core/state";
import { drawBotChance } from "./bot-events";
import type { BotMemory } from "./bot-events";
import type { CampaignPersonalityExtras } from "./campaign-types";
import { createBotMemory } from "./human-bot";
import type { PersonalityConfig } from "./types";

const BUG_SENSE_SPEED_BONUS = 0.15;
const BOSS_SCAN_LINES = 6;
const BOSS_RAPID_TAP_MULTIPLIER = 1.5;
const MIN_MTTR_ACTION_SEC = 1.5;
const ACT2_REQUIRED_BOSS_IDS: readonly string[] = ["act2_the_audit", "act2_3am_sev1"];
const MODEL_TIER_PRIORITY: readonly string[] = [
  "quill-swarm",
  "quill-3-reasoning",
  "quill-2-turbo",
  "quill-agent",
  "quill-chat",
  "tab-complete",
];

/** Extended mutable memory for a Full V1 3-act human-speed bot (kept separate from GameState). */
export interface CampaignBotMemory {
  readonly base: BotMemory;
  seenBossKey: string | null;
  bossNextActionAtSec: number;
  seenConflictId: string | null;
  conflictReadyAtSec: number;
  seenJobHopOfferAtSec: number | null;
}

/** Creates deterministic bot memory for a Full V1 3-act campaign run. */
export function createCampaignBotMemory(seed: number): CampaignBotMemory {
  return {
    base: createBotMemory(seed),
    seenBossKey: null,
    bossNextActionAtSec: 0,
    seenConflictId: null,
    conflictReadyAtSec: 0,
    seenJobHopOfferAtSec: null,
  };
}

/** Computes realistic human tap-to-review reading delay scaled by Review Speed and Bug Sense. */
export function computeCampaignReviewReadSec(
  state: GameState,
  lineCount: number,
  config: PersonalityConfig,
): number {
  const costs = config.humanCosts;
  const speedBoost =
    sumUpgradeEffect(state, "review_speed_pct") +
    (hasUpgradeEffect(state, "bug_sense") ? BUG_SENSE_SPEED_BONUS : 0);
  const raw = (costs.reviewBaseSec + costs.reviewPerLineSec * lineCount) / (1 + speedBoost);
  return Math.min(costs.reviewMaxSec, Math.max(costs.reviewMinSec, raw));
}

function bossActionIntervalSec(
  state: GameState,
  boss: ActiveBossState,
  config: PersonalityConfig,
): number {
  const kind = boss.minigameKind;
  if (kind === "multi_stage_sev1") {
    const mttrMult = 1 + sumUpgradeEffect(state, "incident_mttr_pct");
    return Math.max(MIN_MTTR_ACTION_SEC, config.humanCosts.incidentTriageLineSec / mttrMult);
  }
  if (kind === "launch_day_traffic" || kind === "live_demo_sprint") {
    return config.humanCosts.tapDelaySec * BOSS_RAPID_TAP_MULTIPLIER;
  }
  return computeCampaignReviewReadSec(state, BOSS_SCAN_LINES, config);
}

/** Advances an active Act boss at steady human speed (no manual burst cheating) or picks the finale ending. */
export function decideBossCommand(
  state: GameState,
  boss: ActiveBossState,
  mem: CampaignBotMemory,
  config: PersonalityConfig,
  extras: CampaignPersonalityExtras,
): Command | null {
  const now = state.clock.elapsedSec;
  const key = `${boss.bossId}:${String(boss.startedAtSec)}:${String(boss.awaitFinaleChoice)}`;
  if (mem.seenBossKey !== key) {
    mem.seenBossKey = key;
    mem.bossNextActionAtSec = now + config.humanCosts.bannerReactionSec;
    return null;
  }
  if (now < mem.bossNextActionAtSec) return null;
  if (boss.awaitFinaleChoice) {
    mem.base.busyUntilSec = now + config.humanCosts.tapDelaySec;
    return { type: "ChooseFinaleEnding", choice: extras.finaleChoice };
  }
  mem.bossNextActionAtSec = now + bossActionIntervalSec(state, boss, config);
  mem.base.busyUntilSec = now + config.humanCosts.tapDelaySec;
  return { type: "TriggerBossAction" };
}

/** Resolves an active interactive Swarm merge conflict after human reaction + snippet read delay. */
export function decideMergeConflictCommand(
  state: GameState,
  mem: CampaignBotMemory,
  config: PersonalityConfig,
  extras: CampaignPersonalityExtras,
): Command | null {
  const conflict = state.mergeConflict;
  if (conflict === null) return null;
  const now = state.clock.elapsedSec;
  if (mem.seenConflictId !== conflict.id) {
    mem.seenConflictId = conflict.id;
    mem.conflictReadyAtSec =
      now + config.humanCosts.bannerReactionSec + extras.mergeConflictReadSec;
    return null;
  }
  if (now < mem.conflictReadyAtSec) return null;
  const pickCorrect = drawBotChance(mem.base, extras.mergeConflictAccuracy);
  const opposite: MergeConflictSide = conflict.correctSide === "ours" ? "theirs" : "ours";
  const choice: MergeConflictSide = pickCorrect ? conflict.correctSide : opposite;
  mem.base.busyUntilSec = now + config.humanCosts.tapDelaySec;
  return { type: "ResolveMergeConflict", choice };
}

/** Triggers Act 1 -> Act 2 promotion or Act 2 -> Act 3 Job Hop once Act 2 bosses are cleared. */
export function decideActTransitionCommand(
  state: GameState,
  mem: CampaignBotMemory,
  config: PersonalityConfig,
  extras: CampaignPersonalityExtras,
): Command | null {
  const now = state.clock.elapsedSec;
  if (state.clock.act === 1 && canPromoteToAct2(state)) {
    mem.base.busyUntilSec = now + config.humanCosts.tapDelaySec;
    return { type: "AdvanceToAct2" };
  }
  if (state.jobHopOffer === null) return null;
  const act2BossesDone = ACT2_REQUIRED_BOSS_IDS.every((id) => state.defeatedBossIds.includes(id));
  if (!act2BossesDone) return null;
  mem.seenJobHopOfferAtSec ??= now;
  if (now - mem.seenJobHopOfferAtSec < config.humanCosts.bannerReactionSec) return null;
  mem.base.busyUntilSec = now + config.humanCosts.tapDelaySec;
  return { type: "JobHop", perkId: extras.jobHopPerk };
}

/** Keeps the highest-tier unlocked model active in Acts 2-3 (prevents accidental Act 3 downgrades). */
export function decideModelSwitchCommand(
  state: GameState,
  mem: CampaignBotMemory,
  config: PersonalityConfig,
): Command | null {
  if (state.clock.act < 2) return null;
  const bestUnlocked = MODEL_TIER_PRIORITY.find((id) => state.model.unlockedModelIds.includes(id));
  if (bestUnlocked === undefined || bestUnlocked === state.model.activeModelId) return null;
  mem.base.busyUntilSec = state.clock.elapsedSec + config.humanCosts.tapDelaySec;
  return { type: "SelectModel", modelId: bestUnlocked };
}

/** Enables personality-appropriate Act 2+ opt-in toggles (YOLO Mode, Friday Deploys). */
export function decideToggleCommand(
  state: GameState,
  mem: CampaignBotMemory,
  config: PersonalityConfig,
  extras: CampaignPersonalityExtras,
): Command | null {
  if (state.clock.act < 2) return null;
  const now = state.clock.elapsedSec;
  if (
    extras.useYoloMode &&
    (state.upgrades.tools["yolo_mode_unlock"] ?? 0) >= 1 &&
    !state.upgrades.toggles.yoloMode
  ) {
    mem.base.busyUntilSec = now + config.humanCosts.tapDelaySec;
    return { type: "ToggleFeature", feature: "yoloMode", enabled: true };
  }
  if (
    extras.useFridayDeploys &&
    (state.upgrades.tools["friday_deploys_unlock"] ?? 0) >= 1 &&
    !state.upgrades.toggles.fridayDeploys
  ) {
    mem.base.busyUntilSec = now + config.humanCosts.tapDelaySec;
    return { type: "ToggleFeature", feature: "fridayDeploys", enabled: true };
  }
  return null;
}
