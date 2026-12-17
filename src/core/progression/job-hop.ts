import type { SettingPatch } from "../commands";
import { EVENTS_TUNING } from "../content/events";
import { ACT1_MODELS } from "../content/models";
import type { PerkId } from "../domain-types";
import { syncDerivedEconomy } from "../economy/income";
import type { GameState, SettingsState } from "../state";
import { reject } from "../step-result";
import type { StepResult } from "../step-result";
import { arr, dollars, hunkCount, ratio, seconds, users } from "../units";
import { getAct1StoryTickets, getFirstAct1StoryTicket } from "./tickets";

function buildFreshSprint(): GameState["sprint"] {
  const storyTickets = getAct1StoryTickets();
  const firstTicket = getFirstAct1StoryTicket();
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

function buildFreshRunFields(state: GameState) {
  const starterModelId = ACT1_MODELS[0].id;
  const midpointDelay = seconds(
    (EVENTS_TUNING.goldenPrompt.minIntervalSec + EVENTS_TUNING.goldenPrompt.maxIntervalSec) / 2,
  );
  return {
    product: { users: users(0), arr: arr(0), dollarsPerSec: dollars(0) },
    model: {
      activeModelId: starterModelId,
      availableModelIds: [starterModelId],
      unlockedModelIds: [starterModelId],
    },
    sprint: buildFreshSprint(),
    editor: {
      hunks: [],
      hunksAcceptedSinceLastCommit: hunkCount(0),
      commitsSinceLastPr: 0,
      pendingPrBugs: [],
      pendingPrCommitHashes: [],
    },
    reviewQueue: [],
    pipeline: { pullRequests: [], gitHistory: [] },
    prod: { latentBugs: [], rolledBack: [], coverageDebt: ratio(0) },
    events: {
      activeEvent: null,
      pendingWarning: null,
      nextGoldenPromptAtSec: seconds(state.clock.elapsedSec + midpointDelay),
      lastIncidentAtSec: null,
    },
    flow: { meter: ratio(0), activeRemainingSec: seconds(0), durationSec: seconds(0) },
    jobHopOffer: null,
  };
}

/**
 * Pure job-hop prestige reset (spec-v1.md §7).
 * Validates perkId against an active jobHopOffer, resets $, Tools, pipeline, editor, product,
 * and act-local ticketsShipped; preserves Skills, Practices, XP, Lessons, and lifetime ARR.
 */
export function jobHop(state: GameState, perkId: PerkId): StepResult {
  const offer = state.jobHopOffer;
  if (offer === null) {
    return reject(state, "JobHop", "invalid_state");
  }
  const trimmedPerk = perkId.trim();
  if (trimmedPerk.length === 0 || !offer.perkChoices.includes(trimmedPerk)) {
    return reject(state, "JobHop", "not_found");
  }

  const hopNumber = state.prestige.hops + 1;
  const perks = state.prestige.perks.includes(trimmedPerk)
    ? state.prestige.perks
    : [...state.prestige.perks, trimmedPerk];

  const reset: GameState = {
    ...state,
    ...buildFreshRunFields(state),
    currencies: { ...state.currencies, dollars: dollars(0) },
    prestige: { ...state.prestige, hops: hopNumber, perks },
    upgrades: {
      ...state.upgrades,
      tools: {},
      toggles: { yoloMode: false, fridayDeploys: false },
    },
    stats: { ...state.stats, ticketsShipped: 0 },
  };

  const synced = syncDerivedEconomy(reset);
  const fullTokens: GameState = {
    ...synced,
    currencies: { ...synced.currencies, tokens: synced.currencies.tokenCap },
  };
  return {
    state: fullTokens,
    events: [{ type: "JobHopCompleted", hopNumber, perkId: trimmedPerk }],
  };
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
