import { err, ok } from "../assert";
import type { Result } from "../assert";
import { resolveModelId, tierOf, TIER_RANK } from "../content/model-tiers";
import type { ModelTierRole } from "../content/schemas";
import { SAVE_VERSION } from "../state";
import {
  createDefaultEra2Seats,
  createDefaultEra3Seats,
  createInitialSquads,
  createInitialV9State,
  DEFAULT_PLAYBOOK_ROUTING,
} from "../state-v9";
import { isFiniteNumber, isPlainObject } from "./guard-utils";
import type { SaveEnvelope, SaveParseError } from "./guard-utils";
import { validateGameState } from "./validate-state";

/** Single pure vN -> vN+1 state schema migration step. Never edit once shipped. */
export interface SaveMigrationStep {
  readonly fromVersion: number;
  readonly toVersion: number;
  readonly migrate: (
    state: Record<string, unknown>,
  ) => Result<Record<string, unknown>, SaveParseError>;
}

function isVeteranV1Save(state: Record<string, unknown>): boolean {
  const clock = isPlainObject(state["clock"]) ? state["clock"] : undefined;
  const stats = isPlainObject(state["stats"]) ? state["stats"] : undefined;
  const act = clock !== undefined && isFiniteNumber(clock["act"]) ? clock["act"] : 1;
  const shipped =
    stats !== undefined && isFiniteNumber(stats["ticketsShipped"]) ? stats["ticketsShipped"] : 0;
  const careerShipped =
    stats !== undefined && isFiniteNumber(stats["careerTicketsShipped"])
      ? stats["careerTicketsShipped"]
      : 0;
  return act > 1 || shipped >= 1 || careerShipped >= 1;
}

function migrateV1StoryBeats(state: Record<string, unknown>): Record<string, unknown> | undefined {
  const rawStory = state["story"];
  if (!isPlainObject(rawStory) || !Array.isArray(rawStory["firedBeatIds"])) return undefined;
  const beats: readonly unknown[] = rawStory["firedBeatIds"];
  if (beats.includes("game_start") && !beats.includes("game_start_emitted")) {
    return { ...rawStory, firedBeatIds: [...beats, "game_start_emitted"] };
  }
  return rawStory;
}

function migrateV1ToV2(
  state: Record<string, unknown>,
): Result<Record<string, unknown>, SaveParseError> {
  const rawTutorial = isPlainObject(state["tutorial"]) ? state["tutorial"] : {};
  const introCompleted =
    typeof rawTutorial["introCompleted"] === "boolean"
      ? rawTutorial["introCompleted"]
      : isVeteranV1Save(state);
  const dismissedStepIds = Array.isArray(rawTutorial["dismissedStepIds"])
    ? rawTutorial["dismissedStepIds"]
    : [];
  const nextStory = migrateV1StoryBeats(state);
  return ok({
    ...state,
    ...(nextStory !== undefined ? { story: nextStory } : {}),
    tutorial: {
      ...rawTutorial,
      introCompleted,
      dismissedStepIds,
    },
  });
}

function remapModelList(raw: unknown): unknown {
  if (!Array.isArray(raw)) return raw;
  const seen = new Set<string>();
  const out: unknown[] = [];
  for (const item of raw) {
    if (typeof item !== "string") {
      out.push(item);
      continue;
    }
    const resolved = resolveModelId(item);
    if (!seen.has(resolved)) {
      seen.add(resolved);
      out.push(resolved);
    }
  }
  return out;
}

function migrateV2Model(raw: unknown): Record<string, unknown> {
  if (!isPlainObject(raw)) return { dryCueShown: false };
  const active =
    typeof raw["activeModelId"] === "string"
      ? resolveModelId(raw["activeModelId"])
      : raw["activeModelId"];
  const dryCueShown = typeof raw["dryCueShown"] === "boolean" ? raw["dryCueShown"] : false;
  return {
    ...raw,
    ...(active !== undefined ? { activeModelId: active } : {}),
    ...(raw["availableModelIds"] !== undefined
      ? { availableModelIds: remapModelList(raw["availableModelIds"]) }
      : {}),
    ...(raw["unlockedModelIds"] !== undefined
      ? { unlockedModelIds: remapModelList(raw["unlockedModelIds"]) }
      : {}),
    dryCueShown,
  };
}

function migrateV2Upgrades(raw: unknown): Record<string, unknown> | undefined {
  if (!isPlainObject(raw) || !isPlainObject(raw["tools"])) return undefined;
  const tools = raw["tools"];
  if (!Object.hasOwn(tools, "quill_2_turbo")) return raw;
  const nextTools: Record<string, unknown> = { ...tools };
  const turboLevel = nextTools["quill_2_turbo"];
  const reasoningLevel = nextTools["quill_3_reasoning"];
  const ownsTurbo = isFiniteNumber(turboLevel) && turboLevel >= 1;
  const ownsReasoning = isFiniteNumber(reasoningLevel) && reasoningLevel >= 1;
  if (ownsTurbo && !ownsReasoning) {
    nextTools["quill_3_reasoning"] = 1;
  }
  delete nextTools["quill_2_turbo"];
  return { ...raw, tools: nextTools };
}

/**
 * Pure, 100% silent v2 -> v3 migration (V7 §5.7):
 * maps retired `quill-2-turbo` -> `quill-3-reasoning` (deduped), transfers `quill_2_turbo`
 * ownership into `quill_3_reasoning` with zero refund/currency/UI changes, and adds `dryCueShown`.
 */
function migrateV2ToV3(
  state: Record<string, unknown>,
): Result<Record<string, unknown>, SaveParseError> {
  const nextModel = migrateV2Model(state["model"]);
  const nextUpgrades = migrateV2Upgrades(state["upgrades"]);
  return ok({
    ...state,
    model: nextModel,
    ...(nextUpgrades !== undefined ? { upgrades: nextUpgrades } : {}),
  });
}

function extractUnlockedTiers(state: Record<string, unknown>): readonly ModelTierRole[] {
  const rawModel = state["model"];
  if (!isPlainObject(rawModel) || !Array.isArray(rawModel["unlockedModelIds"])) {
    return ["starter"];
  }
  const seen = new Set<ModelTierRole>();
  for (const id of rawModel["unlockedModelIds"]) {
    if (typeof id === "string") seen.add(tierOf(id));
  }
  if (seen.size === 0) seen.add("starter");
  return [...seen].sort((a, b) => TIER_RANK[b] - TIER_RANK[a]);
}

function buildV4MigratedV9(state: Record<string, unknown>): Record<string, unknown> {
  const base = createInitialV9State();
  const rawClock = isPlainObject(state["clock"]) ? state["clock"] : undefined;
  const act = rawClock !== undefined && isFiniteNumber(rawClock["act"]) ? rawClock["act"] : 1;
  if (act <= 1) return { ...base };
  const ownedDesc = extractUnlockedTiers(state);
  const coderTier = ownedDesc[0] ?? "starter";
  const reviewerTier = ownedDesc[1] ?? coderTier;
  const seats =
    act >= 3
      ? createDefaultEra3Seats(coderTier, reviewerTier)
      : createDefaultEra2Seats(coderTier, reviewerTier);
  return {
    ...base,
    org: { ...base.org, seats },
    endless: {
      ...base.endless,
      squads: createInitialSquads(seats, DEFAULT_PLAYBOOK_ROUTING),
    },
  };
}

/**
 * Pure, 100% silent v3 -> v4 migration (V9):
 * hydrates `v9` with sensible act-aware defaults (Era 2 Foreman / Era 3 Org Map seats filled from
 * already-owned Teraflop tiers) with zero currency, upgrade, or progress loss.
 */
function migrateV3ToV4(
  state: Record<string, unknown>,
): Result<Record<string, unknown>, SaveParseError> {
  if (isPlainObject(state["v9"])) return ok(state);
  return ok({ ...state, v9: buildV4MigratedV9(state) });
}

/** Ordered registry of shipped vN -> vN+1 migrations. Append new steps when SAVE_VERSION bumps. */
export const SAVE_MIGRATIONS: readonly SaveMigrationStep[] = [
  {
    fromVersion: 1,
    toVersion: 2,
    migrate: migrateV1ToV2,
  },
  {
    fromVersion: 2,
    toVersion: 3,
    migrate: migrateV2ToV3,
  },
  {
    fromVersion: 3,
    toVersion: 4,
    migrate: migrateV3ToV4,
  },
];

interface RawSaveEnvelope {
  readonly version: number;
  readonly savedAt: number;
  readonly state: Record<string, unknown>;
}

function parseRawEnvelope(
  raw: unknown,
  maxSupportedVersion: number,
): Result<RawSaveEnvelope, SaveParseError> {
  if (!isPlainObject(raw)) {
    return err({ kind: "invalid_envelope", message: "Save root must be a plain object" });
  }
  const version = raw["version"];
  if (!isFiniteNumber(version) || !Number.isInteger(version) || version < 1) {
    return err({ kind: "invalid_envelope", message: "Save version must be a positive integer" });
  }
  if (version > maxSupportedVersion) {
    return err({
      kind: "unsupported_future_version",
      version,
      maxSupportedVersion,
      message: `Save version ${String(version)} is newer than supported version ${String(maxSupportedVersion)}`,
    });
  }
  const savedAt = raw["savedAt"];
  if (!isFiniteNumber(savedAt) || savedAt < 0) {
    return err({
      kind: "invalid_envelope",
      message: "Save savedAt must be a non-negative finite timestamp",
    });
  }
  const state = raw["state"];
  if (!isPlainObject(state)) {
    return err({ kind: "invalid_envelope", message: "Save state must be a plain object" });
  }
  return ok({ version, savedAt: Math.trunc(savedAt), state });
}

/** Runs sequential vN -> vN+1 migrations from envelope.version up to targetVersion. */
export function runMigrationSteps(
  raw: unknown,
  migrations: readonly SaveMigrationStep[],
  targetVersion: number,
): Result<SaveEnvelope, SaveParseError> {
  const envelope = parseRawEnvelope(raw, targetVersion);
  if (!envelope.ok) return envelope;

  let currentVersion = envelope.value.version;
  let currentState = envelope.value.state;

  while (currentVersion < targetVersion) {
    const step = migrations.find((candidate) => candidate.fromVersion === currentVersion);
    if (step?.toVersion !== currentVersion + 1) {
      return err({
        kind: "invalid_envelope",
        message: `Missing migration step from v${String(currentVersion)} to v${String(currentVersion + 1)}`,
      });
    }
    const migrated = step.migrate(currentState);
    if (!migrated.ok) return migrated;
    currentState = migrated.value;
    currentVersion = step.toVersion;
  }

  const validated = validateGameState(currentState);
  if (!validated.ok) return validated;

  return ok({
    version: targetVersion,
    savedAt: envelope.value.savedAt,
    state: validated.value,
  });
}

/** Validates an untrusted save envelope, applies sequential migrations, and validates GameState. */
export function migrateSave(raw: unknown): Result<SaveEnvelope, SaveParseError> {
  return runMigrationSteps(raw, SAVE_MIGRATIONS, SAVE_VERSION);
}
