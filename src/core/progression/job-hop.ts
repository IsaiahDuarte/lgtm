import { assertNever } from "../assert";
import type { SettingPatch } from "../commands";
import { getJobHopPerk } from "../content/act23/bosses-endings";
import { ALL_UPGRADES, getStoryTicketsForAct, getUpgradeDef } from "../content/catalog";
import { DOPAMINE_TUNING } from "../content/dopamine-tuning";
import { EVENTS_TUNING } from "../content/events";
import { ACT1_MODELS } from "../content/models";
import type { ActNumber, CareerLevel, PerkId } from "../domain-types";
import { syncDerivedEconomy } from "../economy/income";
import type { DomainEvent } from "../events";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState, SettingsState } from "../state";
import { resetV6ForJobHop } from "../state-v6";
import { resetV9ForJobHop } from "../state-v9";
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
    layoffBlitzRemainingSec: seconds(0),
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
      dryCueShown: state.model.dryCueShown,
    },
    sprint: buildFreshSprintForAct(targetAct),
    editor: {
      hunks: [],
      hunksAcceptedSinceLastCommit: hunkCount(0),
      commitsSinceLastPr: 0,
      pendingPrBugs: [],
      pendingPrCommitHashes: [],
      pendingPrBlocks: [],
      comboCount: 0,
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
    model: { ...state.model, activeModelId: modelId, availableModelIds, unlockedModelIds },
    upgrades: { ...state.upgrades, tools: nextTools },
  };
}

function applyAct3BaselineCarryover(state: GameState): GameState {
  const baselineTools: Readonly<Partial<Record<string, number>>> = {
    ...state.upgrades.tools,
    auto_commit: 1,
    ci_pipeline: 1,
    auto_merge: 1,
    auto_deploy: 1,
    quill_chat: 1,
    quill_agent: 1,
  };
  const withTools: GameState = {
    ...state,
    upgrades: { ...state.upgrades, tools: baselineTools },
  };
  const withChat = applyStartingModelPerk(withTools, "quill-chat");
  return applyStartingModelPerk(withChat, "quill-agent");
}

function applyDotfilesBundle(state: GameState): GameState {
  const cfg = DOPAMINE_TUNING.jobHop;
  return {
    ...state,
    upgrades: {
      ...state.upgrades,
      tools: {
        ...state.upgrades.tools,
        merge_queue: Math.max(
          state.upgrades.tools["merge_queue"] ?? 0,
          cfg.dotfilesMergeQueueLevels,
        ),
        fast_stream: Math.max(
          state.upgrades.tools["fast_stream"] ?? 0,
          cfg.dotfilesFastStreamLevels,
        ),
        plus_plan: Math.max(state.upgrades.tools["plus_plan"] ?? 0, cfg.dotfilesPlusPlanLevels),
      },
    },
  };
}

function applySeniorTitleBundle(state: GameState, modelId: string): GameState {
  const withModel = applyStartingModelPerk(state, modelId);
  const cfg = DOPAMINE_TUNING.jobHop;
  return {
    ...withModel,
    currencies: { ...withModel.currencies, dollars: cfg.seniorStartingDollars },
    upgrades: {
      ...withModel.upgrades,
      tools: {
        ...withModel.upgrades.tools,
        plus_plan: Math.max(withModel.upgrades.tools["plus_plan"] ?? 0, cfg.seniorPlusPlanLevels),
        fast_stream: Math.max(
          withModel.upgrades.tools["fast_stream"] ?? 0,
          cfg.seniorFastStreamLevels,
        ),
      },
    },
  };
}

function applyJobHopPerk(state: GameState, perkId: PerkId, targetAct: ActNumber): GameState {
  const base = targetAct === 3 ? applyAct3BaselineCarryover(state) : state;
  const perk = getJobHopPerk(perkId);
  if (perk === undefined) return base;
  const { effect } = perk;
  switch (effect.kind) {
    case "starting_dollars":
      return { ...base, currencies: { ...base.currencies, dollars: effect.amount } };
    case "starting_upgrade": {
      if (perk.id === "bring_your_dotfiles") return applyDotfilesBundle(base);
      const def = getUpgradeDef(effect.upgradeId);
      if (def === undefined) return base;
      return {
        ...base,
        upgrades: {
          ...base.upgrades,
          [def.category]: { ...base.upgrades[def.category], [def.id]: 1 },
        },
      };
    }
    case "starting_model":
      return applySeniorTitleBundle(base, effect.modelId);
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

function buildJobHopReset(
  state: GameState,
  targetAct: ActNumber,
  hopNumber: number,
  perks: readonly PerkId[],
): GameState {
  const act2ClearSec =
    state.clock.act === 2 && targetAct === 3
      ? (state.stats.act2ClearSec ?? state.clock.elapsedSec)
      : state.stats.act2ClearSec;
  return {
    ...state,
    ...buildFreshRunFields(state, targetAct),
    currencies: { ...state.currencies, dollars: dollars(0) },
    prestige: {
      ...state.prestige,
      lifetimeArr: arr(Math.max(state.prestige.lifetimeArr, state.product.arr)),
      hops: hopNumber,
      perks,
    },
    upgrades: { ...state.upgrades, tools: {}, toggles: { yoloMode: false, fridayDeploys: false } },
    story: { ...state.story, layoffBlitzTicketsShipped: 0 },
    tutorial: state.tutorial.introCompleted
      ? state.tutorial
      : { ...state.tutorial, introCompleted: true },
    stats: {
      ...state.stats,
      ticketsShipped: 0,
      careerTicketsShipped: Math.max(state.stats.careerTicketsShipped, state.stats.ticketsShipped),
      peakDollarsPerSec: dollars(
        Math.max(state.stats.peakDollarsPerSec, state.product.dollarsPerSec),
      ),
      act2ClearSec,
    },
    v6: resetV6ForJobHop(state.v6),
    v9: resetV9ForJobHop(state.v9, targetAct),
  };
}

/** Pure job-hop prestige reset (spec-v1.md §7): resets run state, preserves career/prestige stats. */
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
  const reset = buildJobHopReset(state, offer.toAct, hopNumber, perks);
  const synced = syncDerivedEconomy(applyJobHopPerk(reset, trimmedPerk, offer.toAct));
  const fullTokens: GameState = {
    ...synced,
    currencies: { ...synced.currencies, tokens: synced.currencies.tokenCap },
  };
  return finalizeJobHopEvents(fullTokens, state.clock.act, offer.toAct, hopNumber, trimmedPerk);
}

/** Dismisses a one-time tutorial tip idempotently. */
export function dismissTip(state: GameState, tipId: string): StepResult {
  if (state.tutorial.dismissedTips.includes(tipId)) return { state, events: [] };
  const dismissedTips = [...state.tutorial.dismissedTips, tipId];
  return {
    state: { ...state, tutorial: { ...state.tutorial, dismissedTips } },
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
