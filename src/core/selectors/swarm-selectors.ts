import type { EditorHunk, PullRequest } from "../domain-types";
import { getTicketDef } from "../progression/tickets";
import type { GameState } from "../state";

/** Operational status rendered inside a live Act 3 Quill Swarm mini-editor lane. */
export type SwarmLaneStatus = "streaming" | "reviewing" | "shipping" | "idle";

/** Deterministic read-only view model for a single Act 3 Quill Swarm mini-editor lane. */
export interface SwarmLaneSnapshot {
  readonly laneId: string;
  readonly laneIndex: number;
  readonly agentName: string;
  readonly fileName: string;
  readonly snippetLines: readonly string[];
  readonly progress01: number;
  readonly status: SwarmLaneStatus;
}

const SWARM_AGENT_NAMES: readonly string[] = [
  "Quill-Alpha",
  "Quill-Beta",
  "Quill-Gamma",
  "Quill-Delta",
];

const MAX_VISIBLE_SWARM_LANES = 4;
const MAX_SNIPPET_LINES = 4;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function basenameOf(filePath: string): string {
  const parts = filePath.split("/");
  return parts[parts.length - 1] ?? filePath;
}

function findLaneHunk(hunks: readonly EditorHunk[], laneIndex: number): EditorHunk | undefined {
  const active = hunks.find(
    (hunk) =>
      hunk.laneIndex === laneIndex &&
      (hunk.status === "streaming" || hunk.status === "pending" || hunk.status === "reviewing"),
  );
  if (active !== undefined) return active;
  for (let i = hunks.length - 1; i >= 0; i -= 1) {
    const candidate = hunks[i];
    if (candidate?.laneIndex === laneIndex) return candidate;
  }
  return undefined;
}

function laneStatusForHunk(status: EditorHunk["status"]): SwarmLaneStatus {
  if (status === "streaming") return "streaming";
  if (status === "pending" || status === "reviewing") return "reviewing";
  return "shipping";
}

function buildHunkLaneSnapshot(
  laneIndex: number,
  agentName: string,
  hunk: EditorHunk,
): SwarmLaneSnapshot {
  const status = laneStatusForHunk(hunk.status);
  const allLines = hunk.lines.map((line) => line.text);
  const visibleCount =
    status === "streaming"
      ? Math.max(1, Math.ceil(allLines.length * clamp01(hunk.streamProgress)))
      : allLines.length;
  return {
    laneId: `lane-${String(laneIndex + 1)}`,
    laneIndex,
    agentName,
    fileName: basenameOf(hunk.filePath),
    snippetLines: allLines.slice(0, Math.min(MAX_SNIPPET_LINES, visibleCount)),
    progress01: status === "streaming" ? clamp01(hunk.streamProgress) : 1,
    status,
  };
}

function buildShippingLaneSnapshot(
  laneIndex: number,
  agentName: string,
  pr: PullRequest,
): SwarmLaneSnapshot {
  const ticket = getTicketDef(pr.ticketId);
  const progress01 =
    pr.status === "waiting_manual"
      ? 1
      : clamp01(1 - pr.stageRemainingSec / Math.max(0.001, pr.stageDurationSec));
  return {
    laneId: `lane-${String(laneIndex + 1)}`,
    laneIndex,
    agentName,
    fileName: `${ticket.domainSlots.component}.tsx`,
    snippetLines: [
      `// PR #${String(ticket.number)} · ${pr.stage.toUpperCase()}`,
      `export const ${ticket.domainSlots.fnName} = () => "${ticket.commitSubject}";`,
    ],
    progress01,
    status: "shipping",
  };
}

function buildIdleLaneSnapshot(
  state: GameState,
  laneIndex: number,
  agentName: string,
): SwarmLaneSnapshot {
  const ticket =
    state.sprint.activeTicketId !== null ? getTicketDef(state.sprint.activeTicketId) : null;
  const fileName = ticket !== null ? `${ticket.domainSlots.component}.tsx` : "workspace.ts";
  return {
    laneId: `lane-${String(laneIndex + 1)}`,
    laneIndex,
    agentName,
    fileName,
    snippetLines: [
      ticket !== null ? `// Queued: ${ticket.title}` : "// Waiting for next ticket",
      "// Ready for next prompt...",
    ],
    progress01: 0,
    status: "idle",
  };
}

/**
 * Returns 2-4 deterministic live mini-editor SwarmLaneSnapshot objects when Quill Swarm
 * is active (`swarmLaneCount >= 2`), or `[]` before Swarm unlocks.
 */
export function getSwarmLanesSnapshot(state: GameState): readonly SwarmLaneSnapshot[] {
  if (state.swarmLaneCount < 2) return [];
  const laneCount = Math.min(MAX_VISIBLE_SWARM_LANES, state.swarmLaneCount);
  const lanes: SwarmLaneSnapshot[] = [];

  for (let laneIndex = 0; laneIndex < laneCount; laneIndex += 1) {
    const agentName = SWARM_AGENT_NAMES[laneIndex] ?? `Quill-${String(laneIndex + 1)}`;
    const hunk = findLaneHunk(state.editor.hunks, laneIndex);
    if (hunk !== undefined) {
      lanes.push(buildHunkLaneSnapshot(laneIndex, agentName, hunk));
      continue;
    }
    const pr = state.pipeline.pullRequests[laneIndex];
    if (pr !== undefined) {
      lanes.push(buildShippingLaneSnapshot(laneIndex, agentName, pr));
      continue;
    }
    lanes.push(buildIdleLaneSnapshot(state, laneIndex, agentName));
  }

  return lanes;
}
