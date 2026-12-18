import { assertNever } from "../assert";
import type { SettingPatch } from "../commands";
import { getJobHopPerk } from "../content/act23/bosses-endings";
import { ALL_UPGRADES, getStoryTicketsForAct, getUpgradeDef } from "../content/catalog";
import { EVENTS_TUNING } from "../content/events";
import { ACT1_MODELS } from "../content/models";
import type { ActNumber, CareerLevel, PerkId } from "../domain-types";
import { syncDerivedEconomy } from "../economy/income";
import type { DomainEvent } from "../events";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState, SettingsState } from "../state";
import { mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { arr, dollars, hunkCount, ratio, seconds, users } from "../units";
import { getFirstStoryTicketForAct } from "./tickets";

function careerLevelForAct(act: ActNumber): CareerLevel {
  if (act === 3) return "senior";
  if (act === 2) return "mid";
  return "junior";
}

function buildFreshSprintForAct(act: ActNumber): GameState["sprint"] {
  const storyTickets = getStoryTicketsForAct(act);
  const firstTicket = getFirstStoryTicketForAct(act);
  return {
    activeTicketId: firstTicket.id,
    ticketsCompleted: 0,
    hunksCommittedInTicket: hunkCount(0),
    hunksRequiredForTicket: firstTicket.hunksRequired,
    backlogOrder: storyTickets.map((ticket) => ticket.id),
    backlogIndex: 0,
    shippedTicketIds: [],
  };
}

function buildFreshEvents(elapsedSec: GameState["clock"]["elapsedSec"]): GameState["events"] {
  const midpointDelay = seconds(
    (EVENTS_TUNING.goldenPrompt.minIntervalSec + EVENTS_TUNING.goldenPrompt.maxIntervalSec) / 2,
  );
  return {
    activeEvent: null,
    pendingWarning: null,
    activeChallenge: null,
    nextGoldenPromptAtSec: seconds(elapsedSec + midpointDelay),
    lastIncidentAtSec: null,
  };
}

function buildFreshRunFields(state: GameState, targetAct: ActNumber) {
  const starterModelId = ACT1_MODELS[0].id;
  return {
    clock: { ...state.clock, act: targetAct, careerLevel: careerLevelForAct(targetAct) },
    product: { users: users(0), arr: arr(0), dollarsPerSec: dollars(0) },
    model: {
      activeModelId: starterModelId,
      availableModelIds: [starterModelId],
      unlockedModelIds: [starterModelId],
    },
    sprint: buildFreshSprintForAct(targetAct),
    editor: {
      hunks: [],
      hunksAcceptedSinceLastCommit: hunkCount(0),
      commitsSinceLastPr: 0,
      pendingPrBugs: [],
      pendingPrCommitHashes: [],
      pendingPrBlocks: [],
    },
    reviewQueue: [],
    pipeline: { pullRequests: [], gitHistory: [] },
    prod: { latentBugs: [], rolledBack: [], coverageDebt: ratio(0) },
    events: buildFreshEvents(state.clock.elapsedSec),
    flow: { meter: ratio(0), activeRemainingSec: seconds(0), durationSec: seconds(0) },
    jobHopOffer: null,
    boss: null,
    bossRetryCooldownSec: seconds(0),
    mergeConflict: null,
    agentAutoPromptCooldownSec: seconds(0),
    swarmLaneCount: 1,
    thinkingBubbleText: null,
  };
}

function applyStartingModelPerk(state: GameState, modelId: string): GameState {
  const unlockUpg = ALL_UPGRADES.find((u) => u.unlocksModelId === modelId);
  const nextTools =
    unlockUpg !== undefined ? { ...state.upgrades.tools, [unlockUpg.id]: 1 } : state.upgrades.tools;
  const availableModelIds = state.model.availableModelIds.includes(modelId)
    ? state.model.availableModelIds
    : [...state.model.availableModelIds, modelId];
  const unlockedModelIds = state.model.unlockedModelIds.includes(modelId)
    ? state.model.unlockedModelIds
    : [...state.model.unlockedModelIds, modelId];
  return {
    ...state,
    model: { activeModelId: modelId, availableModelIds, unlockedModelIds },
    upgrades: { ...state.upgrades, tools: nextTools },
  };
}

function applyJobHopPerk(state: GameState, perkId: PerkId): GameState {
  const perk = getJobHopPerk(perkId);
  if (perk === undefined) return state;
  const { effect } = perk;
  switch (effect.kind) {
    case "starting_dollars":
      return {
        ...state,
        currencies: { ...state.currencies, dollars: effect.amount },
      };
    case "starting_upgrade": {
      const def = getUpgradeDef(effect.upgradeId);
      if (def === undefined) return state;
      return {
        ...state,
        upgrades: {
          ...state.upgrades,
          [def.category]: { ...state.upgrades[def.category], [def.id]: 1 },
        },
      };
    }
    case "starting_model":
      return applyStartingModelPerk(state, effect.modelId);
    default:
      return assertNever(effect);
  }
}

function finalizeJobHopEvents(
  state: GameState,
  fromAct: ActNumber,
  toAct: ActNumber,
  hopNumber: number,
  perkId: PerkId,
): StepResult {
  const events: DomainEvent[] = [{ type: "JobHopCompleted", hopNumber, perkId }];
  if (toAct !== fromAct) {
    events.push({
      type: "ActAdvanced",
      from: fromAct,
      to: toAct,
      careerLevel: state.clock.careerLevel,
    });
  }
  if (toAct !== 3) return { state, events };
  const welcomeSq = mergeResult(events, triggerSquawk(state, { kind: "act_start", act: 3 }));
  return mergeResult(
    welcomeSq.events,
    triggerSquawk(welcomeSq.state, { kind: "job_hop_accepted", perkId }),
  );
}

/**
 * Pure job-hop prestige reset (spec-v1.md §7).
 * Validates perkId against an active jobHopOffer, promotes to offer.toAct (Act 3 Sprout),
 * applies the chosen offer perk, resets $/Tools/pipeline/editor/product/act-local ticketsShipped,
 * and preserves Skills, Practices, XP, Lessons, achievements, and lifetime ARR.
 */
export function jobHop(state: GameState, perkId: PerkId): StepResult {
  const offer = state.jobHopOffer;
  if (offer === null) return reject(state, "JobHop", "invalid_state");
  const trimmedPerk = perkId.trim();
  if (trimmedPerk.length === 0 || !offer.perkChoices.includes(trimmedPerk)) {
    return reject(state, "JobHop", "not_found");
  }

  const hopNumber = state.prestige.hops + 1;
  const perks = state.prestige.perks.includes(trimmedPerk)
    ? state.prestige.perks
    : [...state.prestige.perks, trimmedPerk];
  const act2ClearSec =
    state.clock.act === 2 && offer.toAct === 3
      ? (state.stats.act2ClearSec ?? state.clock.elapsedSec)
      : state.stats.act2ClearSec;
  const reset: GameState = {
    ...state,
    ...buildFreshRunFields(state, offer.toAct),
    currencies: { ...state.currencies, dollars: dollars(0) },
    prestige: { ...state.prestige, hops: hopNumber, perks },
    upgrades: {
      ...state.upgrades,
      tools: {},
      toggles: { yoloMode: false, fridayDeploys: false },
    },
    tutorial: state.tutorial.introCompleted
      ? state.tutorial
      : { ...state.tutorial, introCompleted: true },
    stats: { ...state.stats, ticketsShipped: 0, act2ClearSec },
  };
  const synced = syncDerivedEconomy(applyJobHopPerk(reset, trimmedPerk));
  const fullTokens: GameState = {
    ...synced,
    currencies: { ...synced.currencies, tokens: synced.currencies.tokenCap },
  };
  return finalizeJobHopEvents(fullTokens, state.clock.act, offer.toAct, hopNumber, trimmedPerk);
}

/** Dismisses a one-time tutorial tip idempotently. */
export function dismissTip(state: GameState, tipId: string): StepResult {
  if (state.tutorial.dismissedTips.includes(tipId)) {
    return { state, events: [] };
  }
  return {
    state: {
      ...state,
      tutorial: {
        ...state.tutorial,
        dismissedTips: [...state.tutorial.dismissedTips, tipId],
      },
    },
    events: [{ type: "TipDismissed", tipId }],
  };
}

/** Applies a gameplay setting patch stored inside GameState. */
export function updateSetting(state: GameState, patch: SettingPatch): StepResult {
  const settings: SettingsState = { ...state.settings, [patch.key]: patch.value };
  return {
    state: { ...state, settings },
    events: [{ type: "SettingUpdated", key: patch.key }],
  };
}
