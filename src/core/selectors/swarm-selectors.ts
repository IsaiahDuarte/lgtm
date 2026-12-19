import { BRAND } from "../content/brand";
import type { EditorHunk, PullRequest } from "../domain-types";
import { getTicketDef } from "../progression/tickets";
import type { GameState } from "../state";

/** Operational status rendered inside a live Act 3 Quill Swarm mini-editor lane. */
export type SwarmLaneStatus = "streaming" | "reviewing" | "shipping" | "idle";

/** Extended Era 3 Org Map lane status including active merge conflicts. */
export type OrgLaneStatus = SwarmLaneStatus | "conflict";

/** Deterministic read-only view model for a single Act 3 Quill Swarm mini-editor lane. */
export interface SwarmLaneSnapshot {
  readonly laneId: string;
  readonly laneIndex: number;
  readonly agentName: string;
  readonly fileName: string;
  readonly snippetLines: readonly string[];
  readonly progress01: number;
  readonly status: SwarmLaneStatus;
  readonly hasConflict?: boolean;
}

/** Era 3 Org Map lane snapshot supporting up to 8 lanes and `"conflict"` status. */
export interface OrgLaneSnapshot {
  readonly laneId: string;
  readonly laneIndex: number;
  readonly agentName: string;
  readonly fileName: string;
  readonly snippetLines: readonly string[];
  readonly progress01: number;
  readonly status: OrgLaneStatus;
  readonly hasConflict: boolean;
}

const SWARM_AGENT_NAMES: readonly string[] = [
  `${BRAND}-Alpha`,
  `${BRAND}-Beta`,
  `${BRAND}-Gamma`,
  `${BRAND}-Delta`,
  `${BRAND}-Epsilon`,
  `${BRAND}-Zeta`,
  `${BRAND}-Eta`,
  `${BRAND}-Theta`,
];

const MAX_VISIBLE_SWARM_LANES = 4;
const MAX_ORG_LANES = 8;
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

function buildConflictLaneSnapshot(
  state: GameState,
  laneIndex: number,
  agentName: string,
): OrgLaneSnapshot | null {
  const conflict = state.mergeConflict;
  if (conflict === null || (conflict.laneA !== laneIndex && conflict.laneB !== laneIndex)) {
    return null;
  }
  const progress01 = clamp01(conflict.remainingSec / Math.max(0.001, conflict.durationSec));
  return {
    laneId: `lane-${String(laneIndex + 1)}`,
    laneIndex,
    agentName,
    fileName: basenameOf(conflict.filePath),
    snippetLines: ["<<<<<<< ours", conflict.oursSnippet, "=======", conflict.theirsSnippet],
    progress01,
    status: "conflict",
    hasConflict: true,
  };
}

/**
 * Returns 2-8 Era 3 Org Map lane snapshots when Quill Swarm is active (`swarmLaneCount >= 2`),
 * including `"conflict"` status when `state.mergeConflict` targets a lane.
 */
export function getOrgLanesSnapshot(state: GameState): readonly OrgLaneSnapshot[] {
  if (state.swarmLaneCount < 2) return [];
  const laneCount = Math.min(MAX_ORG_LANES, state.swarmLaneCount);
  const lanes: OrgLaneSnapshot[] = [];

  for (let laneIndex = 0; laneIndex < laneCount; laneIndex += 1) {
    const agentName = SWARM_AGENT_NAMES[laneIndex] ?? `${BRAND}-${String(laneIndex + 1)}`;
    const conflictLane = buildConflictLaneSnapshot(state, laneIndex, agentName);
    if (conflictLane !== null) {
      lanes.push(conflictLane);
      continue;
    }
    const hunk = findLaneHunk(state.editor.hunks, laneIndex);
    if (hunk !== undefined) {
      lanes.push({ ...buildHunkLaneSnapshot(laneIndex, agentName, hunk), hasConflict: false });
      continue;
    }
    const pr = state.pipeline.pullRequests[laneIndex];
    if (pr !== undefined) {
      lanes.push({ ...buildShippingLaneSnapshot(laneIndex, agentName, pr), hasConflict: false });
      continue;
    }
    lanes.push({ ...buildIdleLaneSnapshot(state, laneIndex, agentName), hasConflict: false });
  }
  return lanes;
}

/**
 * Returns 2-4 deterministic live mini-editor SwarmLaneSnapshot objects when Quill Swarm
 * is active (`swarmLaneCount >= 2`), or `[]` before Swarm unlocks.
 */
export function getSwarmLanesSnapshot(state: GameState): readonly SwarmLaneSnapshot[] {
  return getOrgLanesSnapshot(state)
    .slice(0, MAX_VISIBLE_SWARM_LANES)
    .map((lane) => ({
      laneId: lane.laneId,
      laneIndex: lane.laneIndex,
      agentName: lane.agentName,
      fileName: lane.fileName,
      snippetLines: lane.snippetLines,
      progress01: lane.progress01,
      status: lane.status === "conflict" ? "reviewing" : lane.status,
      ...(lane.hasConflict ? { hasConflict: true } : {}),
    }));
}
