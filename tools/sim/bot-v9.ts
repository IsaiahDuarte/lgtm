import type { Command } from "../../src/core/commands";
import { getModelCapabilities } from "../../src/core/content/catalog";
import type { ModelTierRole } from "../../src/core/content/schemas";
import { V6_TUNING } from "../../src/core/content/v6/tuning-v6";
import { getEndlessOkr } from "../../src/core/content/v9/endless-okrs";
import type { PlaybookId, TicketRiskClass } from "../../src/core/content/v9/playbooks";
import type { EditorHunk } from "../../src/core/domain-types";
import { effectivePromptTokenCost, effectiveSkimAccuracy } from "../../src/core/formulas";
import { effectiveAiReviewTokenCost } from "../../src/core/formulas-v1";
import type { GameState } from "../../src/core/state";
import type {
  EscalationDecision,
  EscalationItem,
  PlaybookRoutingMap,
} from "../../src/core/state-v9";
import { hasBatchSkimUnlocked, hasPromptLatchUpgrade } from "../../src/core/v9/act1-automation";
import { getOwnedModelTiers } from "../../src/core/v9/agent-org";
import { getHunkRiskTag } from "../../src/core/v9/risk-tags";
import { isPlaybookRoutingUnlocked } from "../../src/core/v9/routing-escalations";
import { drawBotChance } from "./bot-events";
import type { BotMemory } from "./bot-events";
import type { PersonalityConfig } from "./types";

const ESCALATION_READ_EXTRA_SEC = 0.8;
const CAREFUL_SEND_BACK_CHANCE = 0.15;
const CAREFUL_TRUST_APPROVE_CHANCE = 0.35;
const YOLO_ESCALATION_APPROVE_CHANCE = 0.65;

/** Tracks V9-specific bot reaction timers separately from pure GameState. */
export interface V9BotMemory {
  seenTeachOfferRuleId: string | null;
  teachReactAtSec: number;
  seenEscalationId: string | null;
  escalationReactAtSec: number;
  seenPostmortemDraftId: string | null;
  postmortemReactAtSec: number;
  lastSquadSwitchAtSec: number;
}

/** Creates initial mutable V9 bot reaction memory. */
export function createV9BotMemory(): V9BotMemory {
  return {
    seenTeachOfferRuleId: null,
    teachReactAtSec: 0,
    seenEscalationId: null,
    escalationReactAtSec: 0,
    seenPostmortemDraftId: null,
    postmortemReactAtSec: 0,
    lastSquadSwitchAtSec: 0,
  };
}

/** Enables Act 1 Prompt Latch when owned and tokens are healthy, saving manual tap overhead. */
export function decidePromptLatchCommand(
  state: GameState,
  bot: BotMemory,
  config: PersonalityConfig,
): Command | null {
  if (!hasPromptLatchUpgrade(state) || state.v9.promptLatchActive) return null;
  if (getModelCapabilities(state.model.activeModelId).autoPrompts) return null;
  if (state.currencies.tokens < effectivePromptTokenCost(state) * 2) return null;
  bot.busyUntilSec = state.clock.elapsedSec + config.humanCosts.tapDelaySec;
  return { type: "TogglePromptLatch", enabled: true };
}

/** Accepts Priya's Teach-the-Bot lint rule offers after human banner reaction delay. */
export function decideTeachOfferCommand(
  state: GameState,
  bot: BotMemory,
  v9Mem: V9BotMemory,
  config: PersonalityConfig,
): Command | null {
  const offer = state.v9.teach.pendingOffer;
  if (offer === null) return null;
  const now = state.clock.elapsedSec;
  if (v9Mem.seenTeachOfferRuleId !== offer.ruleId) {
    v9Mem.seenTeachOfferRuleId = offer.ruleId;
    v9Mem.teachReactAtSec = now + config.humanCosts.bannerReactionSec;
    return null;
  }
  if (now < v9Mem.teachReactAtSec) return null;
  bot.busyUntilSec = now + config.humanCosts.tapDelaySec;
  return { type: "RespondTeachOffer", accept: true };
}

/** Returns true when a careful bot should always inspect a pending hunk based on V9 risk/handoff. */
export function shouldCarefulAlwaysReviewHunk(state: GameState, hunk: EditorHunk): boolean {
  if (state.clock.act === 1) return getHunkRiskTag(hunk) !== "boilerplate";
  return hunk.handoff?.handoffState === "flagged";
}

/** Triggers Batch Skim on pending Act 1 boilerplate hunks once Sharp Skim is unlocked. */
export function decideBatchSkimCommand(
  state: GameState,
  bot: BotMemory,
  config: PersonalityConfig,
): Command | null {
  if (state.clock.act !== 1 || config.personality !== "careful" || !hasBatchSkimUnlocked(state)) {
    return null;
  }
  if (effectiveSkimAccuracy(state) < 0.7) return null;
  if (state.currencies.tokens < effectiveAiReviewTokenCost(state)) return null;
  const hasBoilerplate = state.editor.hunks.some(
    (h) => h.status === "pending" && !h.reviewedByPlayer && getHunkRiskTag(h) === "boilerplate",
  );
  if (!hasBoilerplate) return null;
  bot.busyUntilSec = state.clock.elapsedSec + V6_TUNING.batchSkim.holdDurationSec;
  return { type: "BatchSkimBoilerplate" };
}

/** Returns true when a careful bot can safely accept a pending hunk without stepping line-by-line. */
export function shouldCarefulFastAcceptHunk(_state: GameState, hunk: EditorHunk): boolean {
  return hunk.autoFixedByRule !== undefined;
}

function desiredTierForSeat(
  owned: readonly ModelTierRole[],
  role: string,
  seatIndex: number,
  isCareful: boolean,
): ModelTierRole | null {
  const top = owned[0] ?? null;
  const second = owned[1] ?? top;
  const fast = owned.includes("fast") ? "fast" : second;
  const heavy = owned.includes("heavy") ? "heavy" : top;
  const workhorse = owned.includes("workhorse") ? "workhorse" : second;
  if (role === "reviewer") {
    if (isCareful) return seatIndex <= 1 ? heavy : (workhorse ?? top);
    return fast;
  }
  if (role === "fixer") return isCareful ? (heavy ?? workhorse) : (workhorse ?? fast);
  if (role === "release") return fast ?? second;
  return top;
}

/** Keeps Era 2 Foreman and Era 3 Org Map seats assigned to personality-optimal owned tiers. */
export function decideOrgSeatCommand(
  state: GameState,
  bot: BotMemory,
  config: PersonalityConfig,
): Command | null {
  if (state.clock.act < 2) return null;
  const owned = getOwnedModelTiers(state);
  if (owned.length === 0) return null;
  const isCareful = config.personality === "careful";

  for (let i = 0; i < state.v9.org.seats.length; i += 1) {
    const seat = state.v9.org.seats[i];
    if (!seat?.enabled) continue;
    const desired = desiredTierForSeat(owned, seat.role, i, isCareful);
    if (desired !== null && seat.tier !== desired) {
      bot.busyUntilSec = state.clock.elapsedSec + config.humanCosts.tapDelaySec;
      return { type: "AssignRoleSeat", seatId: seat.seatId, tier: desired };
    }
  }
  return null;
}

function featurePlaybookForOkr(okrId: string | undefined): PlaybookId {
  if (okrId === "okr_zero_sev1") return "gatekeeper";
  if (okrId === "okr_ship_frenzy" || okrId === "okr_token_diet") return "ship_it";
  if (okrId === "okr_migration_quarter") return "two_key";
  return "fan_out";
}

function desiredRoutingForState(state: GameState, isCareful: boolean): PlaybookRoutingMap {
  if (!isCareful) {
    return {
      boilerplate: "ship_it",
      feature: "fan_out",
      risky: "fan_out",
      migration: "ship_it",
    };
  }
  const activeOkr = state.v9.endless.okr;
  const okrDef = activeOkr !== null ? getEndlessOkr(activeOkr.okrId) : undefined;
  return {
    boilerplate: "ship_it",
    feature: featurePlaybookForOkr(okrDef?.id),
    risky: "gatekeeper",
    migration: "two_key",
  };
}

const RISK_CLASS_ORDER: readonly TicketRiskClass[] = [
  "boilerplate",
  "feature",
  "risky",
  "migration",
];

/** Configures Era 3 & Endless Playbook Routing per ticket risk class and active OKR mutator. */
export function decidePlaybookRoutingCommand(
  state: GameState,
  bot: BotMemory,
  config: PersonalityConfig,
): Command | null {
  if (!isPlaybookRoutingUnlocked(state)) return null;
  const desired = desiredRoutingForState(state, config.personality === "careful");
  for (const riskClass of RISK_CLASS_ORDER) {
    const target = desired[riskClass];
    if (state.v9.org.routing[riskClass] !== target) {
      bot.busyUntilSec = state.clock.elapsedSec + config.humanCosts.tapDelaySec;
      return { type: "SetPlaybookRouting", riskClass, playbook: target };
    }
  }
  return null;
}

function pickEscalationDecision(
  item: EscalationItem,
  bot: BotMemory,
  config: PersonalityConfig,
): EscalationDecision {
  if (config.personality === "careful") {
    if (item.confidencePct < 72 && drawBotChance(bot, CAREFUL_SEND_BACK_CHANCE)) {
      return "send_back";
    }
    if (item.reason === "gatekeeper_risky") {
      return drawBotChance(bot, CAREFUL_TRUST_APPROVE_CHANCE) ? "approve" : "block";
    }
    return item.confidencePct >= 78 || drawBotChance(bot, CAREFUL_TRUST_APPROVE_CHANCE)
      ? "approve"
      : "block";
  }
  return drawBotChance(bot, YOLO_ESCALATION_APPROVE_CHANCE) ? "approve" : "block";
}

/** Resolves queued Era 3 Escalation Queue items after human reaction and summary read delay. */
export function decideEscalationCommand(
  state: GameState,
  bot: BotMemory,
  v9Mem: V9BotMemory,
  config: PersonalityConfig,
): Command | null {
  const item = state.v9.org.escalations[0];
  if (item === undefined) return null;
  const now = state.clock.elapsedSec;
  if (v9Mem.seenEscalationId !== item.id) {
    v9Mem.seenEscalationId = item.id;
    v9Mem.escalationReactAtSec =
      now + config.humanCosts.bannerReactionSec + ESCALATION_READ_EXTRA_SEC;
    return null;
  }
  if (now < v9Mem.escalationReactAtSec) return null;
  bot.busyUntilSec = now + config.humanCosts.tapDelaySec;
  const decision = pickEscalationDecision(item, bot, config);
  return { type: "ResolveEscalation", escalationId: item.id, decision };
}

/** Handles Endless Postmortem 1-of-3 perk drafts and periodic multi-squad management. */
export function decideEndlessOrgCommand(
  state: GameState,
  bot: BotMemory,
  v9Mem: V9BotMemory,
  config: PersonalityConfig,
): Command | null {
  const draft = state.v9.endless.postmortemDraft;
  const now = state.clock.elapsedSec;
  if (draft !== null) {
    if (v9Mem.seenPostmortemDraftId !== draft.id) {
      v9Mem.seenPostmortemDraftId = draft.id;
      v9Mem.postmortemReactAtSec = now + config.humanCosts.bannerReactionSec;
      return null;
    }
    if (now < v9Mem.postmortemReactAtSec) return null;
    const perkId = draft.options[0];
    if (perkId === undefined) return null;
    bot.busyUntilSec = now + config.humanCosts.tapDelaySec;
    return { type: "PickPostmortemPerk", perkId };
  }
  if (state.v9.endless.squads.length > 1 && now - v9Mem.lastSquadSwitchAtSec >= 120) {
    v9Mem.lastSquadSwitchAtSec = now;
    const nextIdx = (state.v9.endless.activeSquadIndex + 1) % state.v9.endless.squads.length;
    bot.busyUntilSec = now + config.humanCosts.tapDelaySec;
    return { type: "SwitchSquad", squadIndex: nextIdx };
  }
  return null;
}
