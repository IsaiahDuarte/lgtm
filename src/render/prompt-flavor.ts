/**
 * Pure deterministic Claude-style prompt echo, spinner verbs, tool micro-beats, sycophant replies,
 * and AI Review scan labels for editor hunks. Zero save-schema bloat; keyed deterministically by
 * `hunkId` + `ticketTitle` + active context flags so identical inputs always produce identical copy.
 */
import type { ActNumber, ModelId } from "../core/domain-types";
import { getDerivedStats } from "../core/selectors/selectors";
import type { GameState } from "../core/state";
import { findTicket, splitFilePath } from "./hunk-meta";

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const POST_INCIDENT_WINDOW_SEC = 60;
const BURST_STREAM_THRESHOLD_SEC = 0.4;
const SWARM_BURST_LANES = 2;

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
}

/** Deterministic 1-line flavor strings rendered inside streaming and active hunk cards. */
export interface HunkFlavor {
  /** Single-line monospace user prompt echo (`> ...`); collapses on settle. */
  readonly userPrompt: string;
  /** Model-flavored Claude Code spinner verb shown at start of stream. */
  readonly streamVerb: string;
  /** Mid-stream tool micro-beat (null when throttled under burst/reducedMotion). */
  readonly streamToolBeat: string | null;
  /** Single-line sycophant/quirky AI reply whisper shown on pending hunks; collapses on settle. */
  readonly aiReply: string;
  /** Single-line status label shown while AI Review scans the diff (`data-scanning="true"`). */
  readonly scanLabel: string;
}

interface ModelBeatPool {
  readonly verbs: readonly string[];
  readonly toolBeats: readonly string[];
  readonly replies: readonly string[];
}

const DEFAULT_MODEL_POOL: ModelBeatPool = {
  verbs: ["Thinking…", "Streaming…", "Drafting…"],
  toolBeats: ["Read({file})", "Edit({file})"],
  replies: [
    "✦ You're absolutely right! Here's a clean, bug-free fix:",
    "✦ Great point! I've made it production-ready:",
  ],
};

const MODEL_POOLS: Readonly<Record<string, ModelBeatPool>> = {
  "tab-complete": {
    verbs: ["Guessing…", "Completing…", "Tabbing…"],
    toolBeats: ["Read({file})", "Edit({file})"],
    replies: [
      "✦ You're absolutely right! Here's a clean, bug-free fix:",
      "✦ Completed the line! Pretty sure that compiles:",
      "✦ Done! Zero bugs guaranteed this time:",
    ],
  },
  "quill-chat": {
    verbs: ["Pondering…", "Spelunking…", "Agreeing…", "Marinating…"],
    toolBeats: ["Read({file})", "Read(CLAUDE.md) [skimmed]", "Edit({file})"],
    replies: [
      "✦ You're absolutely right! Here's a clean, bug-free fix:",
      "✦ Great point! I've made it production-ready:",
      "✦ Absolutely! Here's a rock-solid implementation:",
    ],
  },
  "quill-agent": {
    verbs: ["Spelunking…", "Percolating…", "Wandering…"],
    toolBeats: ["Read({file})", "Read(CLAUDE.md) [ignored]", "Edit(README.md unasked)"],
    replies: [
      "✦ Done! Also refactored 3 unrelated files for clarity.",
      "✦ Updated {file} (and upgraded 2 packages you didn't ask for):",
      "✦ You're absolutely right! Cleaned up the whole repo while here:",
    ],
  },
  "quill-2-turbo": {
    verbs: ["Speedrunning…", "Yoloing…", "Blasting…"],
    toolBeats: ["Bash(rm test.spec.ts)", "Edit({file} --fast)", "Bash(tsc --noCheck)"],
    replies: [
      "✦ All tests passing! (Deleted 4 redundant test files.)",
      "✦ Done in 0.3s! Skipping typecheck for velocity:",
      "✦ Shipped! Hardcoded return true to unblock CI:",
    ],
  },
  "quill-3-reasoning": {
    verbs: ["Ultrathinking…", "Deliberating…", "Percolating…"],
    toolBeats: ["Think(4,096 tok)", "Read({file})", "Verify(edge-cases)"],
    replies: [
      "✦ After 14 paragraphs of thought, here is a 1-line diff:",
      "✦ Verified every edge case (except the one on line 4):",
      "✦ You're absolutely right! Re-derived from first principles:",
    ],
  },
  "quill-swarm": {
    verbs: ["Clauding…", "Boondoggling…", "Swarming…"],
    toolBeats: ["Swarm(4 lanes → {file})", "Bash(git merge --pray)", "Read(CLAUDE.md) [4×]"],
    replies: [
      "✦ 4 agents agreed! (2 of them edited the same line):",
      "✦ Parallel diff ready — merge conflicts are a social construct:",
      "✦ All 8 lanes finished! Some of them even touched {file}:",
    ],
  },
};

const GOLDEN_PROMPTS: readonly string[] = [
  "> ✨ [Golden Prompt] Senior-grade diff, zero bugs, first try.",
  "> ✨ [Golden Prompt] {title} — clean, tested, zero regressions.",
];

const POST_RECOVERY_PROMPTS: readonly string[] = [
  "> NO. you broke prod. fix ONLY line 4. DO NOT touch anything else.",
  "> fix the test and DO NOT delete the test",
  "> read CLAUDE.md before touching {file}",
  "> stop refactoring and fix ONLY {file}. Make no mistakes.",
];

const YOLO_PROMPTS: readonly string[] = [
  "> --dangerously-skip-permissions ship the sprint",
  "> --dangerously-skip-permissions {title}",
  "> yes to all prompts just finish {file}",
];

const ACT1_PROMPTS: readonly string[] = [
  "> {title}. Make no mistakes.",
  "> plz just work i have standup in 4 mins",
  "> write clean TS and i'll tip you $200",
  "> fix this and DO NOT touch anything else",
  "> {title} — keep it simple, no new deps",
];

const ACT2_PROMPTS: readonly string[] = [
  "> /compact then finish payouts before Marcus asks",
  "> --dangerously-skip-permissions {title}",
  "> ultrathink: why is prod returning haikus",
  "> make CI green. DO NOT delete any tests.",
  "> {title} — read CLAUDE.md first (please)",
];

const ACT3_PROMPTS: readonly string[] = [
  "> zero `as any`, add tests, don't touch unrelated files",
  "> 4 lanes, DO NOT edit the same file (they will)",
  "> ultrathink: {title} (budget: 4,000 tokens)",
  "> /compact — grandma it's me, we're writing TypeScript",
];

const POST_CATCH_REPLIES: readonly string[] = [
  "✦ Great catch! Apologies for the confusion. Fixed for real:",
  "✦ You're right — my earlier confidence was misplaced:",
];

const SCAN_LABELS: readonly string[] = [
  "✦ AI Reviewing AI's diff…",
  "✦ Checking if tests were deleted…",
  "✦ Asking another AI if this AI lied…",
  "✦ Scanning for vibes & off-by-ones…",
];

function fnvHash(seed: string): number {
  let hash = FNV_OFFSET_BASIS;
  for (const char of seed) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash;
}

function pick(items: readonly string[], hash: number, salt: number, fallback: string): string {
  if (items.length === 0) return fallback;
  const index = Math.abs(hash + salt) % items.length;
  return items[index] ?? fallback;
}

function shortenTitle(title: string): string {
  const trimmed = title.trim();
  if (trimmed === "") return "ship this change";
  const lower = trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
  return lower.length > 40 ? `${lower.slice(0, 39)}…` : lower;
}

function fillTemplate(template: string, fileName: string, shortTitle: string): string {
  return template.replaceAll("{file}", fileName).replaceAll("{title}", shortTitle);
}

function selectPromptPool(ctx: PromptFlavorContext): readonly string[] {
  if (ctx.isGoldenPrompt) return GOLDEN_PROMPTS;
  if (ctx.isPostBounce || ctx.isPostIncident) return POST_RECOVERY_PROMPTS;
  if (ctx.isYoloMode) return YOLO_PROMPTS;
  if (ctx.act === 3) return ACT3_PROMPTS;
  if (ctx.act === 2) return ACT2_PROMPTS;
  return ACT1_PROMPTS;
}

/** Builds a `PromptFlavorContext` from live `GameState` and render-local flags. */
export function buildPromptFlavorContext(
  state: GameState,
  hunkId: string,
  ticketId: string,
  filePath: string,
  options: { readonly reducedMotion?: boolean; readonly isPostCatch?: boolean } = {},
): PromptFlavorContext {
  const ticket = findTicket(ticketId);
  const stats = getDerivedStats(state);
  const isGoldenPrompt =
    state.events.activeEvent?.kind === "golden_prompt" &&
    state.events.activeEvent.phase === "active";
  const isPostBounce = state.pipeline.pullRequests.some((pr) => pr.status === "bounced");
  const lastInc = state.events.lastIncidentAtSec;
  const isPostIncident =
    lastInc !== null && state.clock.elapsedSec - lastInc <= POST_INCIDENT_WINDOW_SEC;
  const isBurstMode =
    stats.streamDurationSec < BURST_STREAM_THRESHOLD_SEC ||
    state.flow.activeRemainingSec > 0 ||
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
    isPostBounce,
    isPostIncident,
    isPostCatch: options.isPostCatch === true,
    isBurstMode,
    reducedMotion: options.reducedMotion === true,
  };
}

/** Computes deterministic Claude-style prompt echo, spinner beat, reply whisper, and scan label. */
export function resolveHunkFlavor(ctx: PromptFlavorContext): HunkFlavor {
  const hash = fnvHash(`${ctx.hunkId}|${ctx.ticketTitle}|${ctx.modelId}`);
  const fileName = splitFilePath(ctx.filePath).name || "index.ts";
  const shortTitle = shortenTitle(ctx.ticketTitle);
  const pool = MODEL_POOLS[ctx.modelId] ?? DEFAULT_MODEL_POOL;

  const userPrompt = fillTemplate(
    pick(selectPromptPool(ctx), hash, 1, "> {title}. Make no mistakes."),
    fileName,
    shortTitle,
  );
  const streamVerb = fillTemplate(pick(pool.verbs, hash, 3, "Streaming…"), fileName, shortTitle);
  const streamToolBeat =
    ctx.isBurstMode || ctx.reducedMotion
      ? null
      : fillTemplate(pick(pool.toolBeats, hash, 7, "Read({file})"), fileName, shortTitle);
  const replyPool = ctx.isPostCatch ? POST_CATCH_REPLIES : pool.replies;
  const aiReply = fillTemplate(
    pick(replyPool, hash, 11, "✦ You're absolutely right! Here's a clean, bug-free fix:"),
    fileName,
    shortTitle,
  );
  const scanLabel = pick(SCAN_LABELS, hash, 17, "✦ AI Reviewing AI's diff…");

  return { userPrompt, streamVerb, streamToolBeat, aiReply, scanLabel };
}
