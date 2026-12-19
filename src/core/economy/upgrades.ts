import { assertNever } from "../assert";
import { ALL_UPGRADES, getModelCapabilities, getModelDef, getUpgradeDef } from "../content/catalog";
import type { V1UpgradeDef } from "../content/catalog";
import type { UpgradeCurrency } from "../content/schemas";
import type {
  CareerLevel,
  ModelId,
  ToggleFeatureKey,
  UpgradeCategory,
  UpgradeId,
} from "../domain-types";
import type { DomainEvent } from "../events";
import { getUpgradeLevel, upgradeCost } from "../formulas";
import { effectiveSwarmLaneCount } from "../formulas-v1";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { dollars, lessons, xp } from "../units";
import { syncDerivedEconomy } from "./income";
import { checkMilestones } from "./milestones";

const CAREER_RANK: Readonly<Record<CareerLevel, number>> = {
  junior: 1,
  mid: 2,
  senior: 3,
};

const ACT2_UNLOCK_ACT = 2;

const TOGGLE_UNLOCK_UPGRADE_ID: Readonly<Record<ToggleFeatureKey, string>> = {
  yoloMode: "yolo_mode_unlock",
  fridayDeploys: "friday_deploys_unlock",
};

function getCurrencyBalance(state: GameState, currency: UpgradeCurrency): number {
  switch (currency) {
    case "dollars":
      return state.currencies.dollars;
    case "xp":
      return state.currencies.xp;
    case "lessons":
      return state.currencies.lessons;
    default:
      return assertNever(currency);
  }
}

function deductCurrency(state: GameState, currency: UpgradeCurrency, amount: number): GameState {
  switch (currency) {
    case "dollars":
      return {
        ...state,
        currencies: {
          ...state.currencies,
          dollars: dollars(Math.max(0, state.currencies.dollars - amount)),
        },
      };
    case "xp":
      return {
        ...state,
        currencies: {
          ...state.currencies,
          xp: xp(Math.max(0, state.currencies.xp - amount)),
        },
      };
    case "lessons":
      return {
        ...state,
        currencies: {
          ...state.currencies,
          lessons: lessons(Math.max(0, state.currencies.lessons - amount)),
        },
      };
    default:
      return assertNever(currency);
  }
}

interface UpgradeWithTicketGate {
  readonly unlockAfterTickets?: number;
}

/** Checks whether an upgrade's career level, ticket gate, prerequisite, and model drop requirements are met. */
export function isUpgradeUnlocked(state: GameState, def: V1UpgradeDef): boolean {
  if (CAREER_RANK[state.clock.careerLevel] < CAREER_RANK[def.requiredCareerLevel]) {
    return false;
  }
  const ticketGate: UpgradeWithTicketGate = def;
  if (
    ticketGate.unlockAfterTickets !== undefined &&
    state.stats.ticketsShipped < ticketGate.unlockAfterTickets
  ) {
    return false;
  }
  if (def.prerequisiteId !== undefined) {
    const prereq = getUpgradeDef(def.prerequisiteId);
    if (prereq === undefined || getUpgradeLevel(state, prereq) < 1) {
      return false;
    }
  }
  if (def.unlocksModelId !== undefined) {
    return state.model.availableModelIds.includes(def.unlocksModelId);
  }
  return true;
}

/** Returns true when an upgrade is unlocked, below maxLevel, and currently affordable. */
export function canAffordUpgrade(state: GameState, def: V1UpgradeDef): boolean {
  const level = getUpgradeLevel(state, def);
  if (level >= def.maxLevel) return false;
  if (!isUpgradeUnlocked(state, def)) return false;
  return getCurrencyBalance(state, def.currency) >= upgradeCost(def, level);
}

function syncModelRuntimeState(state: GameState): GameState {
  const swarmLaneCount = effectiveSwarmLaneCount(state);
  const showsBubble = getModelCapabilities(state.model.activeModelId).showsThinkingBubble;
  return {
    ...state,
    swarmLaneCount,
    thinkingBubbleText: showsBubble ? state.thinkingBubbleText : null,
  };
}

function applyModelUnlock(state: GameState, def: V1UpgradeDef): StepResult {
  if (def.effectKind !== "unlock_model" || def.unlocksModelId === undefined) {
    return { state: syncModelRuntimeState(state), events: [] };
  }
  const modelId = def.unlocksModelId;
  const unlockedModelIds = state.model.unlockedModelIds.includes(modelId)
    ? state.model.unlockedModelIds
    : [...state.model.unlockedModelIds, modelId];
  const withModel: GameState = {
    ...state,
    model: { ...state.model, activeModelId: modelId, unlockedModelIds },
  };
  return {
    state: syncModelRuntimeState(withModel),
    events: [
      { type: "ModelUnlocked", modelId },
      { type: "ModelSelected", modelId },
    ],
  };
}

/** Purchases a single level of any Act 1-3 Tool, Skill, or Practice upgrade. */
export function buyUpgrade(
  state: GameState,
  category: UpgradeCategory,
  upgradeId: UpgradeId,
): StepResult {
  const def = getUpgradeDef(upgradeId);
  if (def?.category !== category) return reject(state, "BuyUpgrade", "not_found");

  const currentLevel = getUpgradeLevel(state, def);
  if (currentLevel >= def.maxLevel) return reject(state, "BuyUpgrade", "invalid_state");
  if (!isUpgradeUnlocked(state, def)) return reject(state, "BuyUpgrade", "locked");

  const cost = upgradeCost(def, currentLevel);
  if (getCurrencyBalance(state, def.currency) < cost) {
    return reject(state, "BuyUpgrade", "insufficient_funds");
  }

  const newLevel = currentLevel + 1;
  const spent = deductCurrency(state, def.currency, cost);
  const upgraded: GameState = {
    ...spent,
    upgrades: {
      ...spent.upgrades,
      [category]: { ...spent.upgrades[category], [def.id]: newLevel },
    },
  };
  const unlockRes = applyModelUnlock(upgraded, def);
  const events: DomainEvent[] = [
    { type: "UpgradePurchased", category, upgradeId: def.id, newLevel },
    ...unlockRes.events,
  ];
  return mergeResult(events, checkMilestones(syncDerivedEconomy(unlockRes.state)));
}

function findCheapestAffordable(state: GameState, category: UpgradeCategory): V1UpgradeDef | null {
  let best: V1UpgradeDef | null = null;
  let bestCost = Number.POSITIVE_INFINITY;
  for (const def of ALL_UPGRADES) {
    if (def.category !== category) continue;
    if (!canAffordUpgrade(state, def)) continue;
    const cost = upgradeCost(def, getUpgradeLevel(state, def));
    if (cost < bestCost) {
      best = def;
      bestCost = cost;
    }
  }
  return best;
}

/** Repeatedly purchases the cheapest affordable upgrade in a category until none remain. */
export function buyAllAffordable(state: GameState, category: UpgradeCategory): StepResult {
  let current = state;
  const events: DomainEvent[] = [];

  for (;;) {
    const nextDef = findCheapestAffordable(current, category);
    if (nextDef === null) break;
    const purchase = buyUpgrade(current, category, nextDef.id);
    current = purchase.state;
    events.push(...purchase.events);
  }

  return { state: current, events };
}

/** Switches the active AI model among already-unlocked V1 models. */
export function selectModel(state: GameState, modelId: ModelId): StepResult {
  if (getModelDef(modelId) === undefined) {
    return reject(state, "SelectModel", "not_found");
  }
  if (!state.model.unlockedModelIds.includes(modelId)) {
    return reject(state, "SelectModel", "locked");
  }
  if (state.model.activeModelId === modelId) {
    return { state, events: [] };
  }
  const next = syncModelRuntimeState({
    ...state,
    model: { ...state.model, activeModelId: modelId },
  });
  return {
    state: next,
    events: [{ type: "ModelSelected", modelId }],
  };
}

/** Toggles an opt-in Act 2+ gameplay risk feature (requires Act 2+ and its unlock upgrade). */
export function toggleFeature(
  state: GameState,
  feature: ToggleFeatureKey,
  enabled: boolean,
): StepResult {
  if (state.clock.act < ACT2_UNLOCK_ACT) {
    return reject(state, "ToggleFeature", "locked");
  }
  const unlockUpgradeId = TOGGLE_UNLOCK_UPGRADE_ID[feature];
  if ((state.upgrades.tools[unlockUpgradeId] ?? 0) < 1) {
    return reject(state, "ToggleFeature", "locked");
  }
  const next: GameState = {
    ...state,
    upgrades: {
      ...state.upgrades,
      toggles: { ...state.upgrades.toggles, [feature]: enabled },
    },
  };
  const events: DomainEvent[] = [{ type: "FeatureToggled", feature, enabled }];
  if (feature === "yoloMode" && enabled && !state.upgrades.toggles.yoloMode) {
    return mergeResult(events, triggerSquawk(next, { kind: "yolo_enabled" }));
  }
  return { state: next, events };
}
