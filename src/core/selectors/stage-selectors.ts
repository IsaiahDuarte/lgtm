import { resolveTicketProductFeature } from "../content/product-features";
import type { ProductFeatureMilestone } from "../content/product-features";
import { CORE_TUNING } from "../content/events";
import type { ActivePrBlock, PipelineStage, PullRequest, TicketId } from "../domain-types";
import { classifyHunkBlockState } from "../editor/commit";
import {
  effectiveHunkCredit,
  effectivePromptPower,
  effectiveTokensPerSec,
  estimatedHunksRemaining,
  estimatedTotalHunksForTicket,
} from "../formulas";
import { effectiveShipRewards } from "../formulas-v1";
import { getTicketDef } from "../progression/tickets";
import type { GameState } from "../state";
import { dollars, users } from "../units";
import type { Dollars, Users } from "../units";

export type { ProductFeatureMilestone } from "../content/product-features";
export {
  effectiveHunkCredit,
  effectivePromptPower,
  effectiveTokensPerSec,
  estimatedHunksRemaining,
  estimatedTotalHunksForTicket,
} from "../formulas";

const SECONDS_PER_MINUTE = 60;

const STAGE_PRIORITY: Readonly<Record<PipelineStage, number>> = {
  ci: 1,
  review: 2,
  merge: 3,
  deploy: 4,
};

/** Compact in-flight PR stub rendered on the 4-slot CI -> Review -> Merge -> Prod conveyor. */
export interface ConveyorPrStub {
  readonly prId: string;
  readonly ticketNumber: number;
  readonly title: string;
  readonly stage: PipelineStage;
  readonly progress01: number;
  readonly hasKnownIssue: boolean;
}

/** Complete read-only stage contract for the V4 PR Card, Pipeline Conveyor, and Product Preview. */
export interface ActivePrStageSnapshot {
  readonly ticketId: TicketId | null;
  readonly ticketNumber: number | null;
  readonly title: string;
  readonly hunksTarget: number;
  readonly hunksTargetRaw?: number;
  readonly hunksCompleted: number;
  readonly hunkCredit?: number;
  readonly creditPerHunk?: number;
  readonly estimatedHunksRemaining?: number;
  readonly estimatedTotalHunks?: number;
  readonly tokensPerSec?: number;
  readonly promptPower?: number;
  readonly payoutPreview: Dollars;
  readonly usersPreview: Users;
  readonly blocks: readonly ActivePrBlock[];
  readonly conveyor: readonly ConveyorPrStub[];
  readonly focusedPrId: string | null;
  readonly productFeatures: readonly ProductFeatureMilestone[];
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function computePrProgress01(pr: PullRequest): number {
  if (pr.status === "waiting_manual") return 1;
  if (pr.status === "bounced") {
    return pr.stage === "ci" ? clamp01(pr.ciChecksPassed / Math.max(1, pr.ciChecksTotal)) : 0;
  }
  const denom = Math.max(0.001, pr.stageDurationSec);
  return clamp01(1 - pr.stageRemainingSec / denom);
}

function toConveyorStub(pr: PullRequest): ConveyorPrStub {
  const ticket = getTicketDef(pr.ticketId);
  return {
    prId: pr.id,
    ticketNumber: ticket.number,
    title: ticket.title,
    stage: pr.stage,
    progress01: computePrProgress01(pr),
    hasKnownIssue: pr.status === "bounced" || pr.bounce !== null,
  };
}

function pickFocusedPrId(pullRequests: readonly PullRequest[]): string | null {
  const bounced = pullRequests.find((pr) => pr.status === "bounced");
  if (bounced !== undefined) return bounced.id;
  const waiting = pullRequests.find((pr) => pr.status === "waiting_manual");
  if (waiting !== undefined) return waiting.id;
  let best: PullRequest | null = null;
  for (const pr of pullRequests) {
    if (best === null || STAGE_PRIORITY[pr.stage] > STAGE_PRIORITY[best.stage]) {
      best = pr;
    }
  }
  return best?.id ?? null;
}

function buildActivePrBlocks(state: GameState, target: number): readonly ActivePrBlock[] {
  const blocks: ActivePrBlock[] = [...state.editor.pendingPrBlocks];
  for (const hunk of state.editor.hunks) {
    blocks.push({ hunkId: hunk.id, state: classifyHunkBlockState(hunk) });
  }
  const capped = blocks.slice(0, Math.max(0, target));
  while (capped.length < target) {
    capped.push({ hunkId: `slot-${String(capped.length)}`, state: "pending" });
  }
  return capped;
}

function collectShippedProductFeatures(state: GameState): readonly ProductFeatureMilestone[] {
  const seen = new Set<string>();
  const features: ProductFeatureMilestone[] = [];
  for (const ticketId of state.sprint.shippedTicketIds) {
    const ticket = getTicketDef(ticketId);
    const feature = resolveTicketProductFeature(ticket);
    if (feature === null || seen.has(feature.featureId)) continue;
    seen.add(feature.featureId);
    features.push(feature);
  }
  return features;
}

/**
 * Computes the read-only V4 stage snapshot for the PR Card, 4-slot Pipeline Conveyor,
 * single focused PR identity, and cumulative Product Preview milestones.
 * Never leaks hidden bug presence on unreviewed accepted hunks or unbounced PRs.
 */
export function getActivePrStageSnapshot(state: GameState): ActivePrStageSnapshot {
  const activeTicketId = state.sprint.activeTicketId;
  const ticket = activeTicketId !== null ? getTicketDef(activeTicketId) : null;
  const hunksTarget = ticket !== null ? state.sprint.hunksRequiredForTicket : 0;
  const blocks = buildActivePrBlocks(state, hunksTarget);
  const hunksCompleted = blocks.filter((block) => block.state !== "pending").length;
  const rewards = ticket !== null ? effectiveShipRewards(state, ticket) : null;
  const payoutPreview =
    rewards !== null
      ? dollars((rewards.arrGained / CORE_TUNING.economy.secondsPerGameYear) * SECONDS_PER_MINUTE)
      : dollars(0);

  const credit = effectiveHunkCredit(state);
  return {
    ticketId: activeTicketId,
    ticketNumber: ticket?.number ?? null,
    title: ticket?.title ?? "",
    hunksTarget,
    hunksTargetRaw: hunksTarget,
    hunksCompleted,
    hunkCredit: credit,
    creditPerHunk: credit,
    estimatedHunksRemaining: estimatedHunksRemaining(state),
    estimatedTotalHunks: ticket !== null ? estimatedTotalHunksForTicket(state) : 0,
    tokensPerSec: effectiveTokensPerSec(state),
    promptPower: effectivePromptPower(state),
    payoutPreview,
    usersPreview: rewards?.usersGained ?? users(0),
    blocks,
    conveyor: state.pipeline.pullRequests.map(toConveyorStub),
    focusedPrId: pickFocusedPrId(state.pipeline.pullRequests),
    productFeatures: collectShippedProductFeatures(state),
  };
}
