import { V6_TUNING } from "../content/v6/tuning-v6";
import { REWRITE_LEGACY_FILES, REWRITE_RUST_MODULES } from "../content/v6/v6-copy";
import type { DomainEvent } from "../events";
import { effectiveRewriteThroughputMultiplier } from "../formulas-v6";
import { drawFrom } from "../rng";
import type { RngState } from "../rng";
import type { GameState } from "../state";
import type { RewriteBlock, RewriteState } from "../state-v6";
import { reject } from "../step-result";
import type { StepResult } from "../step-result";
import { ratio, seconds } from "../units";
import type { Seconds } from "../units";

function hasBlockingStateForRewrite(state: GameState): boolean {
  return (
    state.v6.rewrite !== null ||
    state.v6.vibe.pending !== null ||
    state.v6.autopilot.phase === "running" ||
    state.boss !== null ||
    state.mergeConflict !== null ||
    state.jobHopOffer !== null ||
    state.ending !== null ||
    state.events.activeEvent?.kind === "incident"
  );
}

/** Returns true when StartRewrite will be accepted (single source of truth for command & selector). */
export function canStartRewrite(state: GameState): boolean {
  return state.v6.debt.level01 >= 1 && !hasBlockingStateForRewrite(state);
}

function generateRewriteBlocks(rngState: RngState): {
  readonly blocks: readonly RewriteBlock[];
  readonly rngState: RngState;
} {
  const cfg = V6_TUNING.rewrite;
  const tileCount = Math.min(cfg.blockCount, cfg.targetSmashes);
  const blocks: RewriteBlock[] = [];
  let rng = rngState;
  const offsetDraw = drawFrom(rng, "v6", (r) => r.nextInt(0, REWRITE_LEGACY_FILES.length - 1));
  rng = offsetDraw.rngState;
  for (let i = 0; i < tileCount; i += 1) {
    const hitsDraw = drawFrom(rng, "v6", (r) => r.nextInt(cfg.minBlockHits, cfg.maxBlockHits));
    rng = hitsDraw.rngState;
    const label =
      REWRITE_LEGACY_FILES[(offsetDraw.value + i) % REWRITE_LEGACY_FILES.length] ??
      `legacy_${String(i)}.js`;
    const rustLabel =
      REWRITE_RUST_MODULES[i % REWRITE_RUST_MODULES.length] ?? `mod_${String(i)}.rs`;
    blocks.push({
      index: i,
      label,
      rustLabel,
      hitsLeft: hitsDraw.value,
      maxHits: hitsDraw.value,
    });
  }
  return { blocks, rngState: rng };
}

function finalizeRewrite(state: GameState, success: boolean): StepResult {
  const cfg = V6_TUNING.techDebt;
  const prevStacks = state.v6.debt.rewriteStacks;
  const nextStacks = success ? Math.min(cfg.rewriteMaxStacks, prevStacks + 1) : prevStacks;
  const nextLevel = success ? ratio(0) : V6_TUNING.rewrite.failDebtResetLevel;
  const nextState: GameState = {
    ...state,
    v6: {
      ...state.v6,
      rewrite: null,
      debt: {
        level01: nextLevel,
        rewriteStacks: nextStacks,
        rewriteAnnounced: false,
      },
      stats: {
        ...state.v6.stats,
        rewrites: state.v6.stats.rewrites + (success ? 1 : 0),
      },
    },
  };
  const throughputMult = effectiveRewriteThroughputMultiplier(nextState);
  return {
    state: nextState,
    events: [{ type: "RewriteCompleted", success, stacks: nextStacks, throughputMult }],
  };
}

/** Starts "The Rewrite" 30s minigame once Tech Debt reaches 100%. */
export function startRewrite(state: GameState): StepResult {
  if (state.v6.debt.level01 < 1) {
    return reject(state, "StartRewrite", "v6_locked");
  }
  if (hasBlockingStateForRewrite(state)) {
    return reject(state, "StartRewrite", "v6_busy");
  }
  const built = generateRewriteBlocks(state.rng);
  const cfg = V6_TUNING.rewrite;
  const target = built.blocks.length;
  const rewrite: RewriteState = {
    remainingSec: cfg.durationSec,
    durationSec: cfg.durationSec,
    blocks: built.blocks,
    smashed: 0,
    target,
  };
  return {
    state: {
      ...state,
      rng: built.rngState,
      v6: { ...state.v6, rewrite },
    },
    events: [{ type: "RewriteStarted", durationSec: cfg.durationSec, target }],
  };
}

/** Smashes a legacy file block inside an active Rewrite minigame, completing early at target. */
export function smashRewriteBlock(state: GameState, blockIndex: number): StepResult {
  const rewrite = state.v6.rewrite;
  if (rewrite === null) return reject(state, "SmashRewriteBlock", "v6_invalid_target");
  if (!Number.isInteger(blockIndex) || blockIndex < 0 || blockIndex >= rewrite.blocks.length) {
    return reject(state, "SmashRewriteBlock", "v6_invalid_target");
  }
  const targetBlock = rewrite.blocks[blockIndex];
  if (targetBlock === undefined || targetBlock.hitsLeft <= 0) {
    return reject(state, "SmashRewriteBlock", "v6_invalid_target");
  }

  const hitsLeft = targetBlock.hitsLeft - 1;
  const updatedBlocks = rewrite.blocks.map((block, idx) =>
    idx === blockIndex ? { ...block, hitsLeft } : block,
  );
  const smashed = rewrite.smashed + (hitsLeft === 0 ? 1 : 0);
  const nextRewrite: RewriteState = { ...rewrite, blocks: updatedBlocks, smashed };
  const updatedState: GameState = { ...state, v6: { ...state.v6, rewrite: nextRewrite } };
  const smashEvent: DomainEvent = {
    type: "RewriteBlockSmashed",
    blockIndex,
    hitsLeft,
    smashed,
    target: rewrite.target,
  };

  if (smashed >= rewrite.target) {
    const done = finalizeRewrite(updatedState, true);
    return { state: done.state, events: [smashEvent, ...done.events] };
  }
  return { state: updatedState, events: [smashEvent] };
}

/** Counts down the 30s timer for an active Rewrite minigame and resolves on timeout. */
export function tickRewrite(state: GameState, dt: Seconds): StepResult {
  const rewrite = state.v6.rewrite;
  if (rewrite === null) return { state, events: [] };
  const remainingSec = seconds(Math.max(0, rewrite.remainingSec - dt));
  if (remainingSec > 0) {
    return {
      state: { ...state, v6: { ...state.v6, rewrite: { ...rewrite, remainingSec } } },
      events: [],
    };
  }
  return finalizeRewrite(state, rewrite.smashed >= rewrite.target);
}
