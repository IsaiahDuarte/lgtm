import { ok } from "../assert";
import type { Result } from "../assert";
import type {
  ActiveBossState,
  BossMinigameKind,
  BossSecretLine,
  EndingState,
  GameEndingId,
  IncidentTier,
} from "../domain-types";
import type { GameState } from "../state";
import { seconds } from "../units";
import {
  corrupt,
  isPlainObject,
  pickActNumber,
  pickLiteral,
  readBool,
  readClampedInt,
  readNonNeg,
  readNullableStr,
  readStrArray,
  requireStr,
  validateArray,
} from "./guard-utils";
import type { SaveParseError } from "./guard-utils";
import { validateMergeConflict } from "./validate-conflict";

const BOSS_MINIGAME_KINDS: readonly BossMinigameKind[] = [
  "live_demo_sprint",
  "merge_conflict_gauntlet",
  "audit_secret_hunt",
  "multi_stage_sev1",
  "launch_day_traffic",
  "the_pr_finale",
];

/** Valid GameEndingId literals for save validation. */
export const GAME_ENDING_IDS: readonly GameEndingId[] = ["ending_lgtm_chaos", "ending_review_true"];

/** Valid MTTR IncidentTier literals for save validation. */
export const INCIDENT_TIER_VALUES: readonly IncidentTier[] = ["S", "A", "B", "C"];

const MAX_SWARM_LANES = 8;

type BossHeader = Pick<ActiveBossState, "bossId" | "act" | "minigameKind">;

function validateBossHeader(
  raw: Record<string, unknown>,
  path: string,
): Result<BossHeader, SaveParseError> {
  const bossId = requireStr(raw, "bossId", `${path}.bossId`);
  const act = pickActNumber(raw["act"], `${path}.act`);
  const kind = pickLiteral(raw["minigameKind"], BOSS_MINIGAME_KINDS, `${path}.minigameKind`);
  if (!bossId.ok) return bossId;
  if (!act.ok) return act;
  if (!kind.ok) return kind;
  return ok({ bossId: bossId.value, act: act.value, minigameKind: kind.value });
}

function validateBossSecretLine(
  raw: unknown,
  path: string,
): Result<BossSecretLine, SaveParseError> {
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object`);
  const index = readClampedInt(raw, "index", 0, `${path}.index`, 0);
  const code = requireStr(raw, "code", `${path}.code`);
  const isSecret = readBool(raw, "isSecret", false, `${path}.isSecret`);
  const scrubbed = readBool(raw, "scrubbed", false, `${path}.scrubbed`);
  const labelRaw = raw["secretLabel"];
  if (!index.ok) return index;
  if (!code.ok) return code;
  if (!isSecret.ok) return isSecret;
  if (!scrubbed.ok) return scrubbed;
  if (labelRaw !== undefined && typeof labelRaw !== "string") {
    return corrupt(`${path}.secretLabel must be a string`);
  }
  return ok({
    index: index.value,
    code: code.value,
    isSecret: isSecret.value,
    scrubbed: scrubbed.value,
    ...(labelRaw !== undefined ? { secretLabel: labelRaw } : {}),
  });
}

type BossTimingSlice = Pick<
  ActiveBossState,
  "startedAtSec" | "remainingSec" | "durationSec" | "stage" | "totalStages" | "progress" | "target"
>;

function validateBossProgress(
  raw: Record<string, unknown>,
  path: string,
): Result<BossTimingSlice, SaveParseError> {
  const started = readNonNeg(raw, "startedAtSec", 0, `${path}.startedAtSec`);
  const remaining = readNonNeg(raw, "remainingSec", 0, `${path}.remainingSec`);
  const duration = readNonNeg(raw, "durationSec", 1, `${path}.durationSec`);
  const totalStages = readClampedInt(raw, "totalStages", 1, `${path}.totalStages`, 1);
  const stage = readClampedInt(raw, "stage", 1, `${path}.stage`, 1);
  const target = readClampedInt(raw, "target", 1, `${path}.target`, 1);
  const progress = readClampedInt(raw, "progress", 0, `${path}.progress`, 0);
  if (!started.ok) return started;
  if (!remaining.ok) return remaining;
  if (!duration.ok) return duration;
  if (!totalStages.ok) return totalStages;
  if (!stage.ok) return stage;
  if (!target.ok) return target;
  if (!progress.ok) return progress;
  return ok({
    startedAtSec: seconds(started.value),
    remainingSec: seconds(remaining.value),
    durationSec: seconds(Math.max(1, duration.value)),
    stage: Math.min(stage.value, totalStages.value),
    totalStages: totalStages.value,
    progress: progress.value,
    target: target.value,
  });
}

/** Validates an ActiveBossState or null. */
export function validateActiveBoss(
  raw: unknown,
  path: string,
): Result<ActiveBossState | null, SaveParseError> {
  if (raw === null || raw === undefined) return ok(null);
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object or null`);
  const header = validateBossHeader(raw, path);
  if (!header.ok) return header;
  const timing = validateBossProgress(raw, path);
  if (!timing.ok) return timing;
  const awaitFinaleChoice = readBool(raw, "awaitFinaleChoice", false, `${path}.awaitFinaleChoice`);
  if (!awaitFinaleChoice.ok) return awaitFinaleChoice;
  const secretLines =
    raw["secretLines"] === undefined
      ? ok(undefined)
      : validateArray(raw["secretLines"], `${path}.secretLines`, validateBossSecretLine);
  if (!secretLines.ok) return secretLines;
  return ok({
    ...header.value,
    ...timing.value,
    awaitFinaleChoice: awaitFinaleChoice.value,
    ...(secretLines.value !== undefined ? { secretLines: secretLines.value } : {}),
  });
}

/** Validates an EndingState or null. */
export function validateEndingState(
  raw: unknown,
  path: string,
): Result<EndingState | null, SaveParseError> {
  if (raw === null || raw === undefined) return ok(null);
  if (!isPlainObject(raw)) return corrupt(`${path} must be an object or null`);
  const chosenEndingId = pickLiteral(
    raw["chosenEndingId"],
    GAME_ENDING_IDS,
    `${path}.chosenEndingId`,
  );
  if (!chosenEndingId.ok) return chosenEndingId;
  const defaultUnlocked: readonly GameEndingId[] = [chosenEndingId.value];
  const unlockedEndingIds =
    raw["unlockedEndingIds"] === undefined
      ? ok(defaultUnlocked)
      : validateArray(raw["unlockedEndingIds"], `${path}.unlockedEndingIds`, (item, itemPath) =>
          pickLiteral(item, GAME_ENDING_IDS, itemPath),
        );
  if (!unlockedEndingIds.ok) return unlockedEndingIds;
  const endlessUnlocked = readBool(raw, "endlessUnlocked", true, `${path}.endlessUnlocked`);
  if (!endlessUnlocked.ok) return endlessUnlocked;
  const endlessActive = readBool(raw, "endlessActive", false, `${path}.endlessActive`);
  if (!endlessActive.ok) return endlessActive;
  const reachedAtSec = readNonNeg(raw, "reachedAtSec", 0, `${path}.reachedAtSec`);
  if (!reachedAtSec.ok) return reachedAtSec;
  return ok({
    chosenEndingId: chosenEndingId.value,
    unlockedEndingIds: unlockedEndingIds.value,
    endlessUnlocked: endlessUnlocked.value,
    endlessActive: endlessActive.value,
    reachedAtSec: seconds(reachedAtSec.value),
  });
}

/** Root Full V1 extension slice defaulted smoothly on older v1 saves. */
export type V1ExtrasSlice = Pick<
  GameState,
  | "achievements"
  | "boss"
  | "bossRetryCooldownSec"
  | "defeatedBossIds"
  | "ending"
  | "mergeConflict"
  | "agentAutoPromptCooldownSec"
  | "swarmLaneCount"
  | "thinkingBubbleText"
>;

type V1RuntimeSlice = Pick<
  GameState,
  | "bossRetryCooldownSec"
  | "mergeConflict"
  | "agentAutoPromptCooldownSec"
  | "swarmLaneCount"
  | "thinkingBubbleText"
>;

type V1AgentSlice = Pick<
  GameState,
  "agentAutoPromptCooldownSec" | "swarmLaneCount" | "thinkingBubbleText"
>;

function validateV1AgentSlice(
  raw: Record<string, unknown>,
  defaults: GameState,
): Result<V1AgentSlice, SaveParseError> {
  const cooldown = readNonNeg(
    raw,
    "agentAutoPromptCooldownSec",
    defaults.agentAutoPromptCooldownSec,
    "agentAutoPromptCooldownSec",
  );
  if (!cooldown.ok) return cooldown;
  const swarmLaneCount = readClampedInt(
    raw,
    "swarmLaneCount",
    defaults.swarmLaneCount,
    "swarmLaneCount",
    1,
  );
  if (!swarmLaneCount.ok) return swarmLaneCount;
  const thinkingBubbleText = readNullableStr(
    raw,
    "thinkingBubbleText",
    defaults.thinkingBubbleText,
    "thinkingBubbleText",
  );
  if (!thinkingBubbleText.ok) return thinkingBubbleText;
  return ok({
    agentAutoPromptCooldownSec: seconds(cooldown.value),
    swarmLaneCount: Math.min(MAX_SWARM_LANES, swarmLaneCount.value),
    thinkingBubbleText: thinkingBubbleText.value,
  });
}

function validateV1RuntimeSlice(
  raw: Record<string, unknown>,
  defaults: GameState,
): Result<V1RuntimeSlice, SaveParseError> {
  const bossRetry = readNonNeg(
    raw,
    "bossRetryCooldownSec",
    defaults.bossRetryCooldownSec,
    "bossRetryCooldownSec",
  );
  if (!bossRetry.ok) return bossRetry;
  const mergeConflict =
    raw["mergeConflict"] === undefined
      ? ok(defaults.mergeConflict)
      : validateMergeConflict(raw["mergeConflict"], "mergeConflict");
  if (!mergeConflict.ok) return mergeConflict;
  const agent = validateV1AgentSlice(raw, defaults);
  if (!agent.ok) return agent;
  return ok({
    bossRetryCooldownSec: seconds(bossRetry.value),
    mergeConflict: mergeConflict.value,
    ...agent.value,
  });
}

/** Validates all Full V1 root extension fields, defaulting cleanly when omitted in v1 saves. */
export function validateV1ExtrasSlice(
  raw: Record<string, unknown>,
  defaults: GameState,
): Result<V1ExtrasSlice, SaveParseError> {
  const achievements = readStrArray(raw, "achievements", defaults.achievements, "achievements");
  if (!achievements.ok) return achievements;
  const boss =
    raw["boss"] === undefined ? ok(defaults.boss) : validateActiveBoss(raw["boss"], "boss");
  if (!boss.ok) return boss;
  const defeatedBossIds = readStrArray(
    raw,
    "defeatedBossIds",
    defaults.defeatedBossIds,
    "defeatedBossIds",
  );
  if (!defeatedBossIds.ok) return defeatedBossIds;
  const ending =
    raw["ending"] === undefined
      ? ok(defaults.ending)
      : validateEndingState(raw["ending"], "ending");
  if (!ending.ok) return ending;
  const runtime = validateV1RuntimeSlice(raw, defaults);
  if (!runtime.ok) return runtime;
  return ok({
    achievements: achievements.value,
    boss: boss.value,
    defeatedBossIds: defeatedBossIds.value,
    ending: ending.value,
    ...runtime.value,
  });
}
