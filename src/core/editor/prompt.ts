import { QUILL_REASONING_MONOLOGUES } from "../content/act23/copy-act23";
import { ACT23_TUNING } from "../content/act23/tuning-act23";
import { getModelCapabilities } from "../content/catalog";
import { CORE_TUNING } from "../content/events";
import type { EditorHunk, QueuedReviewItem } from "../domain-types";
import { checkMilestones } from "../economy/milestones";
import type { DomainEvent } from "../events";
import {
  effectiveComboMultiplier,
  effectiveHunkCredit,
  effectivePromptTokenCost,
  effectiveStreamDurationSec,
  hunkAcceptBountyDollars,
} from "../formulas";
import { computeSustainedHunksPerSec } from "../formulas-v1";
import { getTicketDef } from "../progression/tickets";
import { drawFrom } from "../rng";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { allocateEntityId, mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addDollars, addHunkCount, addXp, ratio, seconds, tokens } from "../units";
import type { Seconds } from "../units";
import { maybeAutoCommit } from "./commit";
import { resolveAcceptDopamine } from "./dopamine";
import { renderEditorHunk } from "./hunk-render";
import { tryAutoScanCompletedHunks } from "../review/auto-scan";
import { primeCritFromThinkingBubble } from "../v6/quirks";
import { stampForemanHandoffOnHunks } from "../v9/org-handoff";
import { tryPairAgentLiteOnCompletedHunks } from "../v9/pair-agent-lite";
import { tryLintAutoFixHunk } from "../v9/teach-the-bot";

function canEmitRateLimitChatter(state: GameState): boolean {
  if (state.currencies.tokens >= effectivePromptTokenCost(state)) return false;
  if (state.reviewQueue.length === 0) return false;
  const lastAt = state.squawk.lastRateLimitChatterAtSec;
  if (lastAt === null) return true;
  return state.clock.elapsedSec - lastAt >= CORE_TUNING.squawk.rateLimitChatterCooldownSec;
}

function maybeEmitRateLimitChatter(state: GameState, events: readonly DomainEvent[]): StepResult {
  if (!canEmitRateLimitChatter(state)) return { state, events };
  const stamped: GameState = {
    ...state,
    squawk: { ...state.squawk, lastRateLimitChatterAtSec: state.clock.elapsedSec },
  };
  return mergeResult(events, triggerSquawk(stamped, { kind: "rate_limited" }));
}

function maybeApplyOverthinkStall(state: GameState, hunk: EditorHunk) {
  const caps = getModelCapabilities(state.model.activeModelId);
  if (caps.overthinkStallSec <= 0) return { state, hunk, thinkingBubbleText: null };
  const roll = drawFrom(state.rng, "editor", (rng) =>
    rng.nextChance(ACT23_TUNING.quirks.quill3StallChance),
  );
  const withRng: GameState = { ...state, rng: roll.rngState };
  if (!roll.value) return { state: withRng, hunk, thinkingBubbleText: null };
  const idx = withRng.nextEntitySeq % QUILL_REASONING_MONOLOGUES.length;
  const bubble = caps.showsThinkingBubble ? (QUILL_REASONING_MONOLOGUES[idx]?.text ?? null) : null;
  const resetState: GameState =
    bubble !== null
      ? {
          ...withRng,
          v6: { ...withRng.v6, quirks: { ...withRng.v6.quirks, bubbleTappedForStall: false } },
        }
      : withRng;
  return {
    state: resetState,
    hunk: { ...hunk, stallRemainingSec: caps.overthinkStallSec },
    thinkingBubbleText: bubble,
  };
}

/** Returns projected ticket hunk progress including accepted and in-flight editor hunks. */
export function projectedTicketHunkProgress(state: GameState): number {
  const acceptedInEditor = state.editor.hunks.filter(
    (h) => h.status === "accepted" || h.status === "fixed",
  ).length;
  const inFlight = state.editor.hunks.length - acceptedInEditor;
  const acceptedCredit = acceptedInEditor > 0 ? state.editor.hunksAcceptedSinceLastCommit : 0;
  return (
    state.sprint.hunksCommittedInTicket + acceptedCredit + inFlight * effectiveHunkCredit(state)
  );
}

/** Spends tokens to prompt the active AI model and stream a new EditorHunk. */
export function promptCode(state: GameState, laneIndex = 0): StepResult {
  if (
    state.sprint.activeTicketId === null ||
    projectedTicketHunkProgress(state) >= state.sprint.hunksRequiredForTicket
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
  const linted = tryLintAutoFixHunk(rendered.state, rendered.hunk);
  const stalled = maybeApplyOverthinkStall(linted.state, linted.hunk);
  const next: GameState = {
    ...stalled.state,
    editor: { ...stalled.state.editor, hunks: [...stalled.state.editor.hunks, stalled.hunk] },
    thinkingBubbleText: stalled.thinkingBubbleText,
  };
  return maybeEmitRateLimitChatter(next, [
    ...linted.events,
    {
      type: "HunkStreamed",
      hunkId: stalled.hunk.id,
      ticketId: ticket.id,
      lineCount: stalled.hunk.lines.length,
      tokensSpent: cost,
    },
  ]);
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
  const nextState: GameState = {
    ...state,
    currencies: {
      ...state.currencies,
      xp: addXp(state.currencies.xp, ACT23_TUNING.quirks.reasoningMonologueXp),
    },
    stats: {
      ...state.stats,
      lifetimeXp: addXp(state.stats.lifetimeXp, ACT23_TUNING.quirks.reasoningMonologueXp),
    },
    thinkingBubbleText: nextText,
  };
  return primeCritFromThinkingBubble(nextState);
}

function advanceStreamingHunk(hunk: EditorHunk, dt: Seconds, duration: Seconds): EditorHunk {
  if (hunk.status !== "streaming") return hunk;
  const { stallRemainingSec, ...base } = hunk;
  const effectiveDt: number =
    stallRemainingSec !== undefined && stallRemainingSec > 0 ? dt - stallRemainingSec : dt;
  if (effectiveDt < 0) {
    return { ...hunk, stallRemainingSec: seconds(-effectiveDt) };
  }
  const target = stallRemainingSec !== undefined ? base : hunk;
  const progress = ratio(target.streamProgress + effectiveDt / duration);
  return progress >= 1
    ? { ...target, streamProgress: ratio(1), status: "pending" as const }
    : { ...target, streamProgress: progress };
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

/** Advances streaming hunks and triggers Auto-Scan, Pair Agent Lite, and Era 2 Foreman handoff. */
export function tickEditorStreamingWithAutoScan(state: GameState, dt: Seconds): StepResult {
  const streamingIds = state.editor.hunks
    .filter((hunk) => hunk.status === "streaming")
    .map((hunk) => hunk.id);
  if (streamingIds.length === 0) return { state, events: [] };

  const streamed = tickEditorStreaming(state, dt);
  const completedIds = streamingIds.filter((id) =>
    streamed.editor.hunks.some((hunk) => hunk.id === id && hunk.status === "pending"),
  );
  const scanned = tryAutoScanCompletedHunks(streamed, completedIds);
  const lite = mergeResult(
    scanned.events,
    tryPairAgentLiteOnCompletedHunks(scanned.state, completedIds),
  );
  return mergeResult(lite.events, stampForemanHandoffOnHunks(lite.state, completedIds));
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

function canAcceptHunk(hunk: EditorHunk): boolean {
  if (hunk.status === "pending") return true;
  return hunk.status === "reviewing" && !hunk.reviewedByPlayer;
}

function buildAcceptedHunkState(
  dopamine: ReturnType<typeof resolveAcceptDopamine>,
  hunkId: string,
): GameState {
  const s = dopamine.state;
  const nextStreak = s.stats.lgtmStreak + 1;
  return {
    ...s,
    currencies: {
      ...s.currencies,
      dollars: addDollars(s.currencies.dollars, dopamine.totalBountyDollars),
      xp: addXp(s.currencies.xp, dopamine.bonusXp),
    },
    editor: {
      ...s.editor,
      hunks: s.editor.hunks.map((item) =>
        item.id === hunkId ? { ...item, status: "accepted" as const } : item,
      ),
      hunksAcceptedSinceLastCommit: addHunkCount(
        s.editor.hunksAcceptedSinceLastCommit,
        dopamine.creditGranted,
      ),
    },
    stats: {
      ...s.stats,
      hunksAccepted: s.stats.hunksAccepted + 1,
      hunksLgtmed: s.stats.hunksLgtmed + 1,
      lgtmStreak: nextStreak,
      maxLgtmStreak: Math.max(s.stats.maxLgtmStreak, nextStreak),
      sustainedHunksPerSec: updatedSustainedThroughput(s),
      lifetimeXp: addXp(s.stats.lifetimeXp, dopamine.bonusXp),
    },
  };
}

/** Accepts (LGTMs) a pending or reviewing hunk, applying combo/crit/credit and auto-committing. */
export function acceptHunk(state: GameState, hunkId: string): StepResult {
  const hunk = state.editor.hunks.find((item) => item.id === hunkId);
  if (hunk === undefined) return reject(state, "AcceptHunk", "not_found");
  if (!canAcceptHunk(hunk)) return reject(state, "AcceptHunk", "invalid_stage");

  const baseBounty = hunkAcceptBountyDollars(state, true);
  const queued = enqueueUnreviewedHunk(state, hunk);
  const dopamine = resolveAcceptDopamine(queued, hunkId, baseBounty, true);
  const acceptedState = buildAcceptedHunkState(dopamine, hunkId);
  const events: DomainEvent[] = [
    ...dopamine.events,
    {
      type: "HunkAccepted",
      hunkId,
      viaLgtm: true,
      hadBug: hunk.bug !== null,
      bountyDollars: dopamine.totalBountyDollars,
      comboMult: effectiveComboMultiplier(acceptedState),
      comboStep: acceptedState.editor.comboCount,
      creditGranted: dopamine.creditGranted,
    },
  ];
  const afterMilestones = mergeResult(events, checkMilestones(acceptedState));
  return mergeResult(afterMilestones.events, maybeAutoCommit(afterMilestones.state));
}
