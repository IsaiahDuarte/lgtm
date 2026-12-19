import type { ModelTierRole } from "../content/schemas";
import type { EditorHunk } from "../domain-types";
import type { GameState } from "../state";
import type { PlaybookId } from "../state-v9";
import type { StepResult } from "../step-result";
import { canQueueEscalation, enqueueEscalation } from "./routing-escalations";

/** Escalation reasons triggered during automated Era 3 agent review. */
export type OrgReviewEscalationReason =
  "reviewer_disagreement" | "low_confidence" | "merge_conflict" | "gatekeeper_risky";

function escalationSummaryFor(
  reason: OrgReviewEscalationReason,
  filePath: string,
  confidencePct: number,
): string {
  if (reason === "gatekeeper_risky") {
    return `Gatekeeper paused risky change in ${filePath} (${String(confidencePct)}%)`;
  }
  if (reason === "reviewer_disagreement") {
    return `Two reviewers disagreed on ${filePath} (${String(confidencePct)}%)`;
  }
  if (reason === "merge_conflict") {
    return `Parallel fan-out conflict in ${filePath} needs tie-break`;
  }
  return `Low reviewer confidence (${String(confidencePct)}%) on ${filePath}`;
}

/** Enqueues an Era 3 review escalation item for a hunk if queue space and spacing allow. */
export function maybeEscalateOrgHunk(
  state: GameState,
  hunk: EditorHunk,
  reason: OrgReviewEscalationReason,
  agentTier: ModelTierRole,
  confidencePct: number,
  playbook: PlaybookId,
): StepResult | null {
  if (!canQueueEscalation(state)) return null;
  return enqueueEscalation(state, {
    reason,
    ticketId: hunk.ticketId,
    hunkId: hunk.id,
    filePath: hunk.filePath,
    agentTier,
    confidencePct,
    suspectedBugType: hunk.bug?.bugType ?? null,
    summary: escalationSummaryFor(reason, hunk.filePath, confidencePct),
    playbook,
  });
}
