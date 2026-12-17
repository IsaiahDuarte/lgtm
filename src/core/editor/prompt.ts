import { CORE_TUNING } from "../content/events";
import type { QueuedReviewItem } from "../domain-types";
import { checkMilestones } from "../economy/milestones";
import type { DomainEvent } from "../events";
import { effectivePromptTokenCost, effectiveStreamDurationSec } from "../formulas";
import { getTicketDef } from "../progression/tickets";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { allocateEntityId, mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addHunkCount, hunkCount, ratio, tokens } from "../units";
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
  const next: GameState = {
    ...rendered.state,
    editor: { ...rendered.state.editor, hunks: [...rendered.state.editor.hunks, rendered.hunk] },
  };
  const events: DomainEvent[] = [
    {
      type: "HunkStreamed",
      hunkId: rendered.hunk.id,
      ticketId: ticket.id,
      lineCount: rendered.hunk.lines.length,
    },
  ];
  return maybeEmitRateLimitChatter(next, events);
}

/** Advances streaming progress on all streaming editor hunks during Tick. */
export function tickEditorStreaming(state: GameState, dt: Seconds): GameState {
  if (!state.editor.hunks.some((hunk) => hunk.status === "streaming")) {
    return state;
  }
  const duration = effectiveStreamDurationSec(state);
  const deltaProgress = dt / duration;
  const updatedHunks = state.editor.hunks.map((hunk) => {
    if (hunk.status !== "streaming") return hunk;
    const progress = ratio(hunk.streamProgress + deltaProgress);
    return progress >= 1
      ? { ...hunk, streamProgress: ratio(1), status: "pending" as const }
      : { ...hunk, streamProgress: progress };
  });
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
    stats: { ...queued.stats, hunksAccepted: queued.stats.hunksAccepted + 1 },
  };

  const events: DomainEvent[] = [
    { type: "HunkAccepted", hunkId, viaLgtm: true, hadBug: hunk.bug !== null },
  ];
  const afterMilestones = mergeResult(events, checkMilestones(acceptedState));
  return mergeResult(afterMilestones.events, maybeAutoCommit(afterMilestones.state));
}
