import { QUILL_REASONING_MONOLOGUES } from "../content/act23/copy-act23";
import { ACT23_TUNING } from "../content/act23/tuning-act23";
import { getModelCapabilities } from "../content/catalog";
import { CORE_TUNING } from "../content/events";
import type { EditorHunk, QueuedReviewItem } from "../domain-types";
import { checkMilestones } from "../economy/milestones";
import type { DomainEvent } from "../events";
import { effectivePromptTokenCost, effectiveStreamDurationSec } from "../formulas";
import { computeSustainedHunksPerSec } from "../formulas-v1";
import { getTicketDef } from "../progression/tickets";
import { drawFrom } from "../rng";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { allocateEntityId, mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addHunkCount, addXp, hunkCount, ratio, seconds, tokens } from "../units";
import type { Seconds } from "../units";
import { maybeAutoCommit } from "./commit";
import { renderEditorHunk } from "./hunk-render";

function canEmitRateLimitChatter(state: GameState): boolean {
  if (state.currencies.tokens >= effectivePromptTokenCost(state)) return false;
  if (state.reviewQueue.length === 0) return false;
  const lastAt = state.squawk.lastRateLimitChatterAtSec;
  if (lastAt === null) return true;
  return state.clock.elapsedSec - lastAt >= CORE_TUNING.squawk.rateLimitChatterCooldownSec;
}

function maybeEmitRateLimitChatter(state: GameState, events: readonly DomainEvent[]): StepResult {
  if (!canEmitRateLimitChatter(state)) {
    return { state, events };
  }
  const stamped: GameState = {
    ...state,
    squawk: { ...state.squawk, lastRateLimitChatterAtSec: state.clock.elapsedSec },
  };
  return mergeResult(events, triggerSquawk(stamped, { kind: "rate_limited" }));
}

function maybeApplyOverthinkStall(
  state: GameState,
  hunk: EditorHunk,
): {
  readonly state: GameState;
  readonly hunk: EditorHunk;
  readonly thinkingBubbleText: string | null;
} {
  const caps = getModelCapabilities(state.model.activeModelId);
  if (caps.overthinkStallSec <= 0) {
    return { state, hunk, thinkingBubbleText: null };
  }
  const roll = drawFrom(state.rng, "editor", (rng) =>
    rng.nextChance(ACT23_TUNING.quirks.quill3StallChance),
  );
  const withRng: GameState = { ...state, rng: roll.rngState };
  if (!roll.value) {
    return { state: withRng, hunk, thinkingBubbleText: null };
  }
  const idx = withRng.nextEntitySeq % QUILL_REASONING_MONOLOGUES.length;
  const bubble = caps.showsThinkingBubble ? (QUILL_REASONING_MONOLOGUES[idx]?.text ?? null) : null;
  return {
    state: withRng,
    hunk: { ...hunk, stallRemainingSec: caps.overthinkStallSec },
    thinkingBubbleText: bubble,
  };
}

/** Spends tokens to prompt the active AI model and stream a new EditorHunk. */
export function promptCode(state: GameState, laneIndex = 0): StepResult {
  if (
    state.sprint.activeTicketId === null ||
    state.sprint.hunksCommittedInTicket + state.editor.hunks.length >=
      state.sprint.hunksRequiredForTicket
  ) {
    return reject(state, "Prompt", "invalid_state");
  }
  const cost = effectivePromptTokenCost(state);
  if (state.currencies.tokens < cost) {
    return reject(state, "Prompt", "insufficient_tokens");
  }

  const spent: GameState = {
    ...state,
    currencies: {
      ...state.currencies,
      tokens: tokens(Math.max(0, state.currencies.tokens - cost)),
    },
  };
  const ticket = getTicketDef(state.sprint.activeTicketId);
  const rendered = renderEditorHunk(spent, ticket, laneIndex);
  const stalled = maybeApplyOverthinkStall(rendered.state, rendered.hunk);
  const next: GameState = {
    ...stalled.state,
    editor: { ...stalled.state.editor, hunks: [...stalled.state.editor.hunks, stalled.hunk] },
    thinkingBubbleText: stalled.thinkingBubbleText,
  };
  const events: DomainEvent[] = [
    {
      type: "HunkStreamed",
      hunkId: stalled.hunk.id,
      ticketId: ticket.id,
      lineCount: stalled.hunk.lines.length,
    },
  ];
  return maybeEmitRateLimitChatter(next, events);
}

/** Awards small flavor XP and cycles Quill 3 Reasoning's "Thinking..." inner monologue. */
export function tapThinkingBubble(state: GameState): StepResult {
  if (state.thinkingBubbleText === null) {
    return reject(state, "TapThinkingBubble", "invalid_state");
  }
  const currentIdx = QUILL_REASONING_MONOLOGUES.findIndex(
    (item) => item.text === state.thinkingBubbleText,
  );
  const nextIdx = (currentIdx + 1) % QUILL_REASONING_MONOLOGUES.length;
  const showsBubble = getModelCapabilities(state.model.activeModelId).showsThinkingBubble;
  const nextText = showsBubble ? (QUILL_REASONING_MONOLOGUES[nextIdx]?.text ?? null) : null;
  return {
    state: {
      ...state,
      currencies: {
        ...state.currencies,
        xp: addXp(state.currencies.xp, ACT23_TUNING.quirks.reasoningMonologueXp),
      },
      thinkingBubbleText: nextText,
    },
    events: [],
  };
}

function clearHunkStall(hunk: EditorHunk): EditorHunk {
  return {
    id: hunk.id,
    laneIndex: hunk.laneIndex,
    ticketId: hunk.ticketId,
    templateId: hunk.templateId,
    filePath: hunk.filePath,
    lines: hunk.lines,
    status: hunk.status,
    streamProgress: hunk.streamProgress,
    bug: hunk.bug,
    reviewedByPlayer: hunk.reviewedByPlayer,
    createdAtSec: hunk.createdAtSec,
    ...(hunk.reviewPenaltySec !== undefined ? { reviewPenaltySec: hunk.reviewPenaltySec } : {}),
    ...(hunk.diffStatOverride !== undefined ? { diffStatOverride: hunk.diffStatOverride } : {}),
  };
}

function advanceStreamingHunk(hunk: EditorHunk, dt: Seconds, duration: Seconds): EditorHunk {
  if (hunk.status !== "streaming") return hunk;
  const stall = hunk.stallRemainingSec ?? seconds(0);
  if (stall > 0) {
    if (dt < stall) {
      return { ...hunk, stallRemainingSec: seconds(stall - dt) };
    }
    const unstalled = clearHunkStall(hunk);
    const leftoverDt = seconds(dt - stall);
    const progress = ratio(unstalled.streamProgress + leftoverDt / duration);
    return progress >= 1
      ? { ...unstalled, streamProgress: ratio(1), status: "pending" as const }
      : { ...unstalled, streamProgress: progress };
  }
  const progress = ratio(hunk.streamProgress + dt / duration);
  return progress >= 1
    ? { ...hunk, streamProgress: ratio(1), status: "pending" as const }
    : { ...hunk, streamProgress: progress };
}

/** Advances streaming progress (and any probabilistic overthink stall) on streaming hunks during Tick. */
export function tickEditorStreaming(state: GameState, dt: Seconds): GameState {
  if (!state.editor.hunks.some((hunk) => hunk.status === "streaming")) {
    return state;
  }
  const duration = effectiveStreamDurationSec(state);
  const updatedHunks = state.editor.hunks.map((hunk) => advanceStreamingHunk(hunk, dt, duration));
  return {
    ...state,
    editor: { ...state.editor, hunks: updatedHunks },
  };
}

function enqueueUnreviewedHunk(
  state: GameState,
  hunk: (typeof state.editor.hunks)[number],
): GameState {
  if (hunk.reviewedByPlayer) return state;
  const queueAlloc = allocateEntityId(state, "q");
  const queuedItem: QueuedReviewItem = {
    id: queueAlloc.id,
    hunkId: hunk.id,
    commitHash: "",
    prId: null,
    ticketId: hunk.ticketId,
    lines: hunk.lines,
    bug: hunk.bug,
    queuedAtSec: queueAlloc.state.clock.elapsedSec,
  };
  return { ...queueAlloc.state, reviewQueue: [...queueAlloc.state.reviewQueue, queuedItem] };
}

function updatedSustainedThroughput(state: GameState): number {
  const isManualBurst =
    state.flow.activeRemainingSec > 0 ||
    (state.events.activeEvent?.kind === "golden_prompt" &&
      state.events.activeEvent.phase === "active");
  if (isManualBurst) return state.stats.sustainedHunksPerSec;
  const steadyRate = computeSustainedHunksPerSec(state);
  const prev = state.stats.sustainedHunksPerSec;
  if (prev <= 0) return steadyRate;
  const alpha = ACT23_TUNING.boss.sustainedSmoothingAlpha;
  return prev * (1 - alpha) + steadyRate * alpha;
}

/** Accepts (LGTMs) a pending or reviewing hunk, queueing unreviewed hunks and auto-committing if owned. */
export function acceptHunk(state: GameState, hunkId: string): StepResult {
  const hunk = state.editor.hunks.find((item) => item.id === hunkId);
  if (hunk === undefined) return reject(state, "AcceptHunk", "not_found");
  if (hunk.status !== "pending" && hunk.status !== "reviewing") {
    return reject(state, "AcceptHunk", "invalid_stage");
  }

  const queued = enqueueUnreviewedHunk(state, hunk);
  const updatedHunks = queued.editor.hunks.map((item) =>
    item.id === hunkId ? { ...item, status: "accepted" as const } : item,
  );
  const nextStreak = queued.stats.lgtmStreak + 1;
  const acceptedState: GameState = {
    ...queued,
    editor: {
      ...queued.editor,
      hunks: updatedHunks,
      hunksAcceptedSinceLastCommit: addHunkCount(
        queued.editor.hunksAcceptedSinceLastCommit,
        hunkCount(1),
      ),
    },
    stats: {
      ...queued.stats,
      hunksAccepted: queued.stats.hunksAccepted + 1,
      hunksLgtmed: queued.stats.hunksLgtmed + 1,
      lgtmStreak: nextStreak,
      maxLgtmStreak: Math.max(queued.stats.maxLgtmStreak, nextStreak),
      sustainedHunksPerSec: updatedSustainedThroughput(queued),
    },
  };

  const events: DomainEvent[] = [
    { type: "HunkAccepted", hunkId, viaLgtm: true, hadBug: hunk.bug !== null },
  ];
  const afterMilestones = mergeResult(events, checkMilestones(acceptedState));
  return mergeResult(afterMilestones.events, maybeAutoCommit(afterMilestones.state));
}
