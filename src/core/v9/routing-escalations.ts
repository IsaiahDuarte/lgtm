import type { ModelTierRole, TicketDef } from "../content/schemas";
import type { BugType, EditorHunk, TicketId } from "../domain-types";
import { acceptHunk } from "../editor/prompt";
import type { DomainEvent } from "../events";
import { effectiveReviewXp } from "../formulas";
import { finalizeReviewedHunk, fixHunkLine } from "../review/review-finalize";
import type { GameState } from "../state";
import type {
  EscalationDecision,
  EscalationItem,
  EscalationReason,
  PlaybookId,
  TicketRiskClass,
} from "../state-v9";
import { allocateEntityId, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addXp, xp } from "../units";
import { classifyTicketRisk } from "./risk-tags";

/** Maximum queued escalations held concurrently so the queue stays actionable. */
export const MAX_ESCALATION_QUEUE = 6;

/** Minimum seconds between automatic Era 3 escalations to keep cadence in 2-5/min band. */
export const MIN_ESCALATION_SPACING_SEC = 12;

const ESCALATION_COACH_XP = xp(10);
const ESCALATION_CLEAN_BLOCK_XP = xp(4);

/** Input payload for enqueueing a new player-facing Escalation Queue item. */
export interface EnqueueEscalationInput {
  readonly reason: EscalationReason;
  readonly ticketId: TicketId;
  readonly hunkId: string | null;
  readonly filePath: string;
  readonly agentTier: ModelTierRole;
  readonly confidencePct: number;
  readonly suspectedBugType: BugType | null;
  readonly summary: string;
  readonly playbook: PlaybookId;
}

/** Returns true when Era 3 Routing Playbooks & Escalation Queue are unlocked. */
export function isPlaybookRoutingUnlocked(state: GameState): boolean {
  return state.clock.act >= 3;
}

/** Returns the configured PlaybookId for a given ticket based on its TicketRiskClass. */
export function getPlaybookForTicket(state: GameState, ticket: TicketDef): PlaybookId {
  return state.v9.org.routing[classifyTicketRisk(ticket)];
}

/** Updates the active squad's playbook assigned to a ticket risk class. */
export function setPlaybookRouting(
  state: GameState,
  riskClass: TicketRiskClass,
  playbook: PlaybookId,
): StepResult {
  if (!isPlaybookRoutingUnlocked(state)) {
    return reject(state, "SetPlaybookRouting", "locked");
  }
  if (state.v9.org.routing[riskClass] === playbook) return { state, events: [] };
  const routing = { ...state.v9.org.routing, [riskClass]: playbook };
  const activeIdx = state.v9.endless.activeSquadIndex;
  const squads = state.v9.endless.squads.map((sq, idx) =>
    idx === activeIdx ? { ...sq, routing } : sq,
  );
  return {
    state: {
      ...state,
      v9: {
        ...state.v9,
        org: { ...state.v9.org, routing },
        endless: { ...state.v9.endless, squads },
      },
    },
    events: [{ type: "PlaybookRoutingUpdated", riskClass, playbook }],
  };
}

/** Returns true if a new escalation can be queued without exceeding cap or spacing rules. */
export function canQueueEscalation(state: GameState, ignoreSpacing = false): boolean {
  if (state.v9.org.escalations.length >= MAX_ESCALATION_QUEUE) return false;
  if (ignoreSpacing) return true;
  const lastAt = state.v9.org.lastEscalationAtSec;
  if (lastAt === null) return true;
  return state.clock.elapsedSec - lastAt >= MIN_ESCALATION_SPACING_SEC;
}

function buildEscalationItem(
  id: string,
  input: EnqueueEscalationInput,
  createdAtSec: GameState["clock"]["elapsedSec"],
): EscalationItem {
  return {
    id,
    reason: input.reason,
    ticketId: input.ticketId,
    hunkId: input.hunkId,
    filePath: input.filePath,
    agentTier: input.agentTier,
    confidencePct: Math.max(0, Math.min(100, Math.round(input.confidencePct))),
    suspectedBugType: input.suspectedBugType,
    summary: input.summary,
    createdAtSec,
    playbook: input.playbook,
  };
}

/** Enqueues an informative escalation item into `v9.org.escalations` when space/cadence allow. */
export function enqueueEscalation(
  state: GameState,
  input: EnqueueEscalationInput,
  ignoreSpacing = false,
): StepResult {
  if (!canQueueEscalation(state, ignoreSpacing)) return { state, events: [] };
  if (
    input.hunkId !== null &&
    state.v9.org.escalations.some((item) => item.hunkId === input.hunkId)
  ) {
    return { state, events: [] };
  }
  const alloc = allocateEntityId(state, "esc");
  const item = buildEscalationItem(alloc.id, input, alloc.state.clock.elapsedSec);
  const next: GameState = {
    ...alloc.state,
    v9: {
      ...alloc.state.v9,
      org: {
        ...alloc.state.v9.org,
        escalations: [...alloc.state.v9.org.escalations, item],
        lastEscalationAtSec: alloc.state.clock.elapsedSec,
      },
    },
  };
  return {
    state: next,
    events: [
      {
        type: "EscalationQueued",
        escalationId: item.id,
        reason: item.reason,
        ticketId: item.ticketId,
        agentTier: item.agentTier,
        confidencePct: item.confidencePct,
      },
    ],
  };
}

function awardEscalationXp(state: GameState, amount: GameState["currencies"]["xp"]): GameState {
  if (amount <= 0) return state;
  return {
    ...state,
    currencies: { ...state.currencies, xp: addXp(state.currencies.xp, amount) },
    stats: { ...state.stats, lifetimeXp: addXp(state.stats.lifetimeXp, amount) },
  };
}

function finalizeCleanBlock(state: GameState, item: EscalationItem, hunk: EditorHunk): StepResult {
  const clean: EditorHunk = { ...hunk, status: "accepted", reviewedByPlayer: true };
  const events: DomainEvent[] = [
    {
      type: "EscalationResolved",
      escalationId: item.id,
      decision: "block",
      bugCaught: false,
      xpEarned: ESCALATION_CLEAN_BLOCK_XP,
    },
  ];
  return finalizeReviewedHunk(state, clean, {
    xpEarned: ESCALATION_CLEAN_BLOCK_XP,
    caughtBugType: null,
    events,
    preserveLgtmStreak: true,
  });
}

function resolveBlockOnHunk(state: GameState, item: EscalationItem, hunk: EditorHunk): StepResult {
  if (hunk.bug === null) return finalizeCleanBlock(state, item, hunk);
  const xpEarned = effectiveReviewXp(state, "eagle_eye");
  const fixed: EditorHunk = {
    ...hunk,
    lines: fixHunkLine(hunk.lines, hunk.bug.lineIndex),
    bug: null,
    status: "fixed",
    reviewedByPlayer: true,
  };
  const events: DomainEvent[] = [
    { type: "BugCaught", hunkId: hunk.id, bugType: hunk.bug.bugType, source: "review", xpEarned },
    {
      type: "EscalationResolved",
      escalationId: item.id,
      decision: "block",
      bugCaught: true,
      xpEarned,
    },
  ];
  return finalizeReviewedHunk(state, fixed, {
    xpEarned,
    caughtBugType: hunk.bug.bugType,
    events,
    preserveLgtmStreak: true,
  });
}

function resolveSendBackOnHunk(
  state: GameState,
  item: EscalationItem,
  hunk: EditorHunk,
): StepResult {
  const bugCaught = hunk.bug !== null;
  const pruned: GameState = {
    ...awardEscalationXp(state, ESCALATION_COACH_XP),
    editor: {
      ...state.editor,
      hunks: state.editor.hunks.filter((h) => h.id !== hunk.id),
    },
  };
  return {
    state: pruned,
    events: [
      {
        type: "EscalationResolved",
        escalationId: item.id,
        decision: "send_back",
        bugCaught,
        xpEarned: ESCALATION_COACH_XP,
      },
    ],
  };
}

function resolveMissingHunkEscalation(
  state: GameState,
  item: EscalationItem,
  decision: EscalationDecision,
): StepResult {
  const xpEarned = decision === "approve" ? ESCALATION_CLEAN_BLOCK_XP : ESCALATION_COACH_XP;
  return {
    state: awardEscalationXp(state, xpEarned),
    events: [
      {
        type: "EscalationResolved",
        escalationId: item.id,
        decision,
        bugCaught: decision !== "approve" && item.suspectedBugType !== null,
        xpEarned,
      },
    ],
  };
}

/** Resolves a queued escalation item with `approve`, `block`, or `send_back`. */
export function resolveEscalation(
  state: GameState,
  escalationId: string,
  decision: EscalationDecision,
): StepResult {
  const item = state.v9.org.escalations.find((entry) => entry.id === escalationId);
  if (item === undefined) return reject(state, "ResolveEscalation", "not_found");

  const dequeued: GameState = {
    ...state,
    v9: {
      ...state.v9,
      org: {
        ...state.v9.org,
        escalations: state.v9.org.escalations.filter((entry) => entry.id !== escalationId),
        escalationsResolved: state.v9.org.escalationsResolved + 1,
      },
    },
  };
  const targetHunk =
    item.hunkId !== null
      ? dequeued.editor.hunks.find(
          (h) => h.id === item.hunkId && (h.status === "pending" || h.status === "reviewing"),
        )
      : undefined;
  if (targetHunk === undefined) return resolveMissingHunkEscalation(dequeued, item, decision);
  if (decision === "block") return resolveBlockOnHunk(dequeued, item, targetHunk);
  if (decision === "send_back") return resolveSendBackOnHunk(dequeued, item, targetHunk);

  const accepted = acceptHunk(dequeued, targetHunk.id);
  const resolvedEvent: DomainEvent = {
    type: "EscalationResolved",
    escalationId: item.id,
    decision: "approve",
    bugCaught: false,
    xpEarned: xp(0),
  };
  return { state: accepted.state, events: [...accepted.events, resolvedEvent] };
}
