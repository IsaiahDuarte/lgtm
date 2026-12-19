import { effectivePromptTokenCost, effectiveSkimAccuracy } from "../formulas";
import { effectiveAiReviewTokenCost } from "../formulas-v1";
import type { GameState } from "../state";
import {
  effectivePairAgentLiteChance,
  hasBatchSkimUnlocked,
  hasPromptLatchUpgrade,
} from "../v9/act1-automation";
import {
  computeOrgTokenBudgetSplit,
  effectiveReviewerSeatCatchRate,
  getOwnedModelTiers,
} from "../v9/agent-org";
import { getHunkRiskTag } from "../v9/risk-tags";
import { isPlaybookRoutingUnlocked } from "../v9/routing-escalations";
import type {
  Act1AutomationView,
  AgentOrgView,
  EndlessOrgView,
  TeachTheBotView,
} from "./v9-selector-types";

export type * from "./v9-selector-types";

/** Read-only selector for Act 1 Prompt Latch, Batch Skim, Pair Agent Lite, and collapsed review. */
export function selectAct1AutomationView(state: GameState): Act1AutomationView {
  const pendingBoilerplateCount = state.editor.hunks.filter(
    (h) => h.status === "pending" && !h.reviewedByPlayer && getHunkRiskTag(h) === "boilerplate",
  ).length;
  const batchSkimUnlocked = hasBatchSkimUnlocked(state);
  const canAffordBatch = state.currencies.tokens >= effectiveAiReviewTokenCost(state);
  return {
    promptLatchUnlocked: hasPromptLatchUpgrade(state),
    promptLatchActive:
      state.v9.promptLatchActive && state.currencies.tokens >= effectivePromptTokenCost(state),
    batchSkimUnlocked,
    pendingBoilerplateCount,
    canBatchSkim: batchSkimUnlocked && pendingBoilerplateCount > 0 && canAffordBatch,
    skimAccuracyPct: Math.round(Math.min(0.9, effectiveSkimAccuracy(state)) * 100),
    pairAgentLiteChancePct: Math.round(effectivePairAgentLiteChance(state) * 100),
    collapsedBoilerplateReview: state.v9.collapsedBoilerplateReview,
  };
}

/** Read-only selector for Teach-the-Bot offers, unlocked lint rules, and Priya trust. */
export function selectTeachTheBotView(state: GameState): TeachTheBotView {
  const teach = state.v9.teach;
  return {
    pendingOffer: teach.pendingOffer,
    queuedCount: teach.queuedOffers.length,
    unlockedRuleIds: teach.unlockedRuleIds,
    unlockedBugTypes: teach.unlockedBugTypes,
    autoFixedCount: teach.autoFixedCount,
    priyaCaughtCount: teach.priyaCaughtCount,
    priyaTrust: teach.priyaTrust,
    priyaSkipsBoilerplate: teach.priyaSkipsBoilerplate,
    catchesByBugType: teach.catchesByBugType,
  };
}

/** Read-only selector for Era 2 Foreman / Era 3 Org Map seats, Playbook Routing & Escalation Queue. */
export function selectAgentOrgView(state: GameState): AgentOrgView {
  const split = computeOrgTokenBudgetSplit(state);
  return {
    unlocked: state.clock.act >= 2,
    isEra3OrgMap: state.clock.act >= 3,
    seats: state.v9.org.seats,
    ownedTiers: getOwnedModelTiers(state),
    activeSeatCount: split.activeSeatCount,
    perSeatTokenShare: split.perSeatShare,
    routingUnlocked: isPlaybookRoutingUnlocked(state),
    routing: state.v9.org.routing,
    escalations: state.v9.org.escalations,
    escalationsResolved: state.v9.org.escalationsResolved,
    fixerIncidentsHandled: state.v9.org.fixerIncidentsHandled,
    fineTuneLevel: (state.upgrades.tools["fine_tune_reviewer"] ?? 0) + state.v9.org.fineTuneLevel,
    reviewerCatchRatesPct: {
      starter: Math.round(effectiveReviewerSeatCatchRate(state, "starter") * 100),
      fast: Math.round(effectiveReviewerSeatCatchRate(state, "fast") * 100),
      workhorse: Math.round(effectiveReviewerSeatCatchRate(state, "workhorse") * 100),
      heavy: Math.round(effectiveReviewerSeatCatchRate(state, "heavy") * 100),
      flagship: Math.round(effectiveReviewerSeatCatchRate(state, "flagship") * 100),
    },
  };
}

/** Read-only selector for Endless Quarterly OKRs, Postmortem 1-of-3 Draft, and Multi-Squads. */
export function selectEndlessOrgView(state: GameState): EndlessOrgView {
  const endless = state.v9.endless;
  return {
    active: state.ending?.endlessActive === true,
    okr: endless.okr,
    postmortemDraft: endless.postmortemDraft,
    pickedPostmortemPerks: endless.pickedPostmortemPerks,
    activeSquadIndex: endless.activeSquadIndex,
    squads: endless.squads,
    multiSquadUnlocked: (state.upgrades.tools["squad_unlock"] ?? 0) > 0,
  };
}
