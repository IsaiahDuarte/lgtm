/**
 * Pure deterministic Claude-style prompt echo, spinner verbs, tool micro-beats and sycophant
 * replies (Quill's quote) for the terminal composer and editor hunks. Zero save-schema bloat;
 * keyed deterministically by `hunkId` + `ticketTitle` + active context flags.
 */
import { brandedName } from "../core/content/brand";
import { resolveModelId, tierOf } from "../core/content/model-tiers";
import type { ActNumber, ModelId } from "../core/domain-types";
import { getDerivedStats } from "../core/selectors/selectors";
import type { GameState } from "../core/state";
import { findTicket, splitFilePath } from "./hunk-meta";
import { ACT1_PROMPTS, ACT2_PROMPTS, ACT3_PROMPTS } from "./prompt-flavor-acts";
import {
  DEFAULT_MODEL_POOL,
  FIRST_TICKET_PROMPT,
  MODEL_POOLS,
  promptLineText,
} from "./prompt-flavor-pools";
import type { PromptLine } from "./prompt-flavor-pools";
import {
  FLOW_PROMPTS,
  GOLDEN_PROMPTS,
  POST_CATCH_PROMPTS,
  POST_CATCH_REPLIES,
  POST_RECOVERY_PROMPTS,
  YOLO_PROMPTS,
} from "./prompt-flavor-situational";

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const POST_INCIDENT_WINDOW_SEC = 60;
const BURST_STREAM_THRESHOLD_SEC = 0.4;
const SWARM_BURST_LANES = 2;
const FALLBACK_REPLY: PromptLine = "✦ You're absolutely right! Here's a clean, bug-free fix:";

/** Pure context snapshot used to derive deterministic inline prompt & agent flavor. */
export interface PromptFlavorContext {
  readonly hunkId: string;
  readonly ticketTitle: string;
  readonly filePath: string;
  readonly modelId: ModelId;
  readonly act: ActNumber;
  readonly isGoldenPrompt: boolean;
  readonly isYoloMode: boolean;
  readonly isPostBounce: boolean;
  readonly isPostIncident: boolean;
  readonly isPostCatch: boolean;
  readonly isBurstMode: boolean;
  readonly reducedMotion: boolean;
  readonly isFlowState?: boolean;
  readonly isFirstTicketPrompt?: boolean;
  /** Uncensored Chat pref: spicy prompt/reply lines swear for real instead of grawlix-masking. */
  readonly uncensored?: boolean;
}

/** Deterministic 1-line flavor strings rendered inside the terminal composer and hunk cards. */
export interface HunkFlavor {
  /** Single-line monospace user prompt echo (`> ...`). */
  readonly userPrompt: string;
  /** Model-flavored Claude Code spinner verb shown at start of stream. */
  readonly streamVerb: string;
  /** Mid-stream tool micro-beat (null when throttled under burst/reducedMotion). */
  readonly streamToolBeat: string | null;
  /** Single-line sycophant/quirky AI reply whisper shown on pending hunks. */
  readonly aiReply: string;
}

/** Branded label for the active AI model from brand.ts + model-tiers.ts (single source of truth). */
export function modelDisplayName(modelId: ModelId): string {
  return brandedName(tierOf(modelId));
}

function fnvHash(seed: string): number {
  let hash = FNV_OFFSET_BASIS;
  for (const char of seed) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash;
}

function pick<T extends PromptLine>(
  items: readonly T[],
  hash: number,
  salt: number,
  fallback: T,
): T {
  if (items.length === 0) return fallback;
  const index = Math.abs(hash + salt) % items.length;
  return items[index] ?? fallback;
}

function shortenTitle(title: string): string {
  const trimmed = title.trim();
  if (trimmed === "") return "ship this change";
  const lower = trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
  return lower.length > 44 ? `${lower.slice(0, 43)}…` : lower;
}

function fillTemplate(template: string, fileName: string, shortTitle: string): string {
  return template.replaceAll("{file}", fileName).replaceAll("{title}", shortTitle);
}

function selectPromptPool(ctx: PromptFlavorContext): readonly PromptLine[] {
  if (ctx.isGoldenPrompt) return GOLDEN_PROMPTS;
  if (ctx.isPostBounce || ctx.isPostIncident) return POST_RECOVERY_PROMPTS;
  if (ctx.isYoloMode) return YOLO_PROMPTS;
  if (ctx.isFirstTicketPrompt === true) return [FIRST_TICKET_PROMPT];
  if (ctx.isFlowState === true) return FLOW_PROMPTS;
  if (ctx.isPostCatch) return POST_CATCH_PROMPTS;
  if (ctx.act === 3) return ACT3_PROMPTS;
  if (ctx.act === 2) return ACT2_PROMPTS;
  return ACT1_PROMPTS;
}

function isOpeningPrompt(state: GameState): boolean {
  return (
    state.clock.act === 1 &&
    state.stats.careerTicketsShipped === 0 &&
    state.sprint.hunksCommittedInTicket === 0 &&
    state.editor.hunksAcceptedSinceLastCommit === 0
  );
}

/** Render-local (non-GameState) inputs: motion pref, recent catch, and Uncensored Chat pref. */
export interface PromptFlavorOptions {
  readonly reducedMotion?: boolean;
  readonly isPostCatch?: boolean;
  readonly uncensored?: boolean;
}

/** Builds a `PromptFlavorContext` from live `GameState` and render-local flags. */
export function buildPromptFlavorContext(
  state: GameState,
  hunkId: string,
  ticketId: string,
  filePath: string,
  options: PromptFlavorOptions = {},
): PromptFlavorContext {
  const ticket = findTicket(ticketId);
  const stats = getDerivedStats(state);
  const activeEv = state.events.activeEvent;
  const isGoldenPrompt = activeEv?.kind === "golden_prompt" && activeEv.phase === "active";
  const lastInc = state.events.lastIncidentAtSec;
  const isPostIncident =
    lastInc !== null && state.clock.elapsedSec - lastInc <= POST_INCIDENT_WINDOW_SEC;
  const isFlowState = state.flow.activeRemainingSec > 0;
  const isBurstMode =
    stats.streamDurationSec < BURST_STREAM_THRESHOLD_SEC ||
    isFlowState ||
    state.upgrades.toggles.yoloMode ||
    state.swarmLaneCount >= SWARM_BURST_LANES;
  return {
    hunkId,
    ticketTitle: ticket?.title ?? "",
    filePath,
    modelId: state.model.activeModelId,
    act: state.clock.act,
    isGoldenPrompt,
    isYoloMode: state.upgrades.toggles.yoloMode,
    isPostBounce: state.pipeline.pullRequests.some((pr) => pr.status === "bounced"),
    isPostIncident,
    isPostCatch: options.isPostCatch === true,
    isBurstMode,
    reducedMotion: options.reducedMotion === true,
    isFlowState,
    isFirstTicketPrompt: isOpeningPrompt(state),
    uncensored: options.uncensored === true,
  };
}

/** Computes deterministic Claude-style prompt echo, spinner beat, and reply whisper. */
export function resolveHunkFlavor(ctx: PromptFlavorContext): HunkFlavor {
  const hash = fnvHash(`${ctx.hunkId}|${ctx.ticketTitle}|${ctx.modelId}`);
  const fileName = splitFilePath(ctx.filePath).name || "index.ts";
  const shortTitle = shortenTitle(ctx.ticketTitle);
  const pool =
    MODEL_POOLS[ctx.modelId] ?? MODEL_POOLS[resolveModelId(ctx.modelId)] ?? DEFAULT_MODEL_POOL;

  const uncensored = ctx.uncensored === true;
  const userPrompt = fillTemplate(
    promptLineText(pick(selectPromptPool(ctx), hash, 1, FIRST_TICKET_PROMPT), uncensored),
    fileName,
    shortTitle,
  );
  const streamVerb = fillTemplate(pick(pool.verbs, hash, 3, "Streaming…"), fileName, shortTitle);
  const streamToolBeat =
    ctx.isBurstMode || ctx.reducedMotion
      ? null
      : fillTemplate(pick(pool.toolBeats, hash, 7, "Read({file})"), fileName, shortTitle);
  const replyPool = ctx.isPostCatch ? POST_CATCH_REPLIES : pool.replies;
  const reply = pick(replyPool, hash, 11, FALLBACK_REPLY);
  const aiReply = fillTemplate(promptLineText(reply, uncensored), fileName, shortTitle);

  return { userPrompt, streamVerb, streamToolBeat, aiReply };
}
