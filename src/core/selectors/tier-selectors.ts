import { brandedName, tierName } from "../content/brand";
import { ALL_UPGRADES, getModelDef } from "../content/catalog";
import { MODEL_ID_BY_TIER, resolveModelId, TIER_ORDER } from "../content/model-tiers";
import { ACT1_MODELS } from "../content/models";
import type { ModelTierRole } from "../content/schemas";
import type { ModelId, UpgradeId } from "../domain-types";
import { isUpgradeUnlocked } from "../economy/upgrades";
import { upgradeCost } from "../formulas";
import {
  effectiveLanesForModel,
  effectivePromptTokenCostForModel,
  tierSpeedTokPerSec,
  tierWeight,
} from "../formulas-tiers";
import type { GameState } from "../state";
import { dollars } from "../units";
import type { Dollars, Tokens } from "../units";

const FINALE_BOSS_ID = "act3_the_pr";

/** Read-only snapshot of a single unlocked model tier for the prompt-stage pill & strip. */
export interface TierOptionSnapshot {
  readonly modelId: ModelId;
  readonly role: ModelTierRole;
  readonly name: string;
  readonly brandedName: string;
  readonly speedTokPerSec: number;
  readonly weight: number;
  readonly tokenCost: Tokens;
  readonly quirkTag: string;
  readonly lanes: number;
  readonly affordable: boolean;
  readonly selected: boolean;
  readonly isFinaleMax: boolean;
}

/** Read-only snapshot of the single next locked tier shown as a ghost tile in the strip. */
export interface TierNextLockedSnapshot {
  readonly modelId: ModelId;
  readonly role: ModelTierRole;
  readonly name: string;
  readonly upgradeId: UpgradeId;
  readonly costDollars: Dollars;
  readonly affordableDollars: boolean;
}

/** Complete V7 model-tier switcher snapshot consumed by Slice 2's pill & strip UI. */
export interface TierSnapshot {
  readonly pillVisible: boolean;
  readonly current: TierOptionSnapshot;
  readonly unlocked: readonly TierOptionSnapshot[];
  readonly nextLocked: TierNextLockedSnapshot | null;
  readonly stanceActive: boolean;
  readonly dryCueEligible: boolean;
  readonly dryCueReadyName: string | null;
}

function buildOption(state: GameState, modelId: ModelId, activeId: ModelId): TierOptionSnapshot {
  const model = getModelDef(modelId) ?? ACT1_MODELS[0];
  const tokenCost = effectivePromptTokenCostForModel(state, model.id);
  return {
    modelId: model.id,
    role: model.tier,
    name: tierName(model.tier),
    brandedName: brandedName(model.tier),
    speedTokPerSec: tierSpeedTokPerSec(state, model.id),
    weight: tierWeight(state, model.id),
    tokenCost,
    quirkTag: model.quirkTag,
    lanes: effectiveLanesForModel(state, model.id),
    affordable: state.currencies.tokens >= tokenCost,
    selected: model.id === activeId,
    isFinaleMax: model.tier === "flagship" && state.boss?.bossId === FINALE_BOSS_ID,
  };
}

function buildNextLocked(
  state: GameState,
  unlockedIds: ReadonlySet<ModelId>,
): TierNextLockedSnapshot | null {
  for (const role of TIER_ORDER) {
    const modelId = MODEL_ID_BY_TIER[role];
    if (unlockedIds.has(modelId)) continue;
    const def = ALL_UPGRADES.find((u) => u.unlocksModelId === modelId);
    if (def === undefined) return null;
    const costDollars = dollars(upgradeCost(def, 0));
    return {
      modelId,
      role,
      name: tierName(role),
      upgradeId: def.id,
      costDollars,
      affordableDollars: isUpgradeUnlocked(state, def) && state.currencies.dollars >= costDollars,
    };
  }
  return null;
}

function hasActiveCoreTakeover(state: GameState): boolean {
  return (
    state.boss !== null ||
    state.mergeConflict !== null ||
    state.v6.rewrite !== null ||
    state.events.activeEvent?.kind === "incident" ||
    state.jobHopOffer !== null ||
    state.v6.vibe.pending !== null
  );
}

/** Projects the V7 5-tier switcher state (pill visibility, unlocked strip, ghost tile, dry-tank cue). */
export function getTierSnapshot(state: GameState): TierSnapshot {
  const activeId = resolveModelId(state.model.activeModelId);
  const unlockedIds = new Set<ModelId>(state.model.unlockedModelIds.map(resolveModelId));
  unlockedIds.add(activeId);
  const unlocked = TIER_ORDER.map((role) => MODEL_ID_BY_TIER[role])
    .filter((id) => unlockedIds.has(id))
    .map((id) => buildOption(state, id, activeId));
  const current = unlocked.find((opt) => opt.selected) ?? buildOption(state, activeId, activeId);
  const pillVisible = unlocked.length >= 2;
  const ready = current.affordable ? undefined : [...unlocked].reverse().find((t) => t.affordable);
  const dryCueReadyName = ready?.name ?? null;
  return {
    pillVisible,
    current,
    unlocked,
    nextLocked: buildNextLocked(state, unlockedIds),
    stanceActive: state.v6.stance !== "standard",
    dryCueEligible:
      pillVisible &&
      !current.affordable &&
      dryCueReadyName !== null &&
      !state.model.dryCueShown &&
      !hasActiveCoreTakeover(state),
    dryCueReadyName,
  };
}
