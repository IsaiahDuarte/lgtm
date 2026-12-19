/**
 * Pure Era 3 Org Map lane model (spec §3.3.2): `getOrgLanesSnapshot` lanes (max 8) as tiles. Most
 * tiles are read-only; a conflict tile is the `CONFLICT` action button and an idle tile is
 * the `Idle · Prompt` key (`Prompt { laneIndex }`). Tiles show the tier emblem + `Lane N` instead
 * of repeating the truncated agent name (the ops strip already names the active agent). DOM-free.
 */
import { tierName } from "../core/content/brand";
import { tierOf } from "../core/content/model-tiers";
import type { ModelTierRole } from "../core/content/schemas";
import type { AgentRoleId } from "../core/content/v9/agent-roles";
import { getOrgLanesSnapshot } from "../core/selectors/v6-selectors";
import type { OrgLaneSnapshot, OrgLaneStatus } from "../core/selectors/v6-selectors";
import { selectAgentOrgView } from "../core/selectors/v9-selectors";
import type { GameState, RoleSeatState } from "../core/state";

export const MAX_ORG_TILES = 8;

export type LaneTileKind = "lane" | "conflict" | "idle";
export type LaneTone = "coding" | "reviewing" | "conflict" | "shipping" | "idle";
export type RoleIconId = "terminal" | "eye" | "wrench" | "layers" | "rocket";

export interface LaneTile {
  readonly key: string;
  readonly laneIndex: number;
  readonly kind: LaneTileKind;
  readonly tone: LaneTone;
  readonly iconId: `tier-${ModelTierRole}`;
  readonly seatId: string | null;
  readonly seatRole: AgentRoleId | null;
  readonly roleIconId: RoleIconId | null;
  readonly roleFull: string;
  readonly roleShort: string;
  readonly agent: string;
  readonly statusWord: string;
  readonly file: string;
  /** `0.000`–`1.000` for the progress bar's `scaleX`. */
  readonly progress: string;
  readonly ariaLabel: string;
}

const ROLE_ICONS: Readonly<Record<AgentRoleId, RoleIconId>> = {
  coder: "terminal",
  reviewer: "eye",
  fixer: "wrench",
  planner: "layers",
  release: "rocket",
};

const ROLE_FULL: Readonly<Record<AgentRoleId, string>> = {
  coder: "Coder",
  reviewer: "Reviewer",
  fixer: "Fixer",
  planner: "Planner",
  release: "Release",
};

const ROLE_SHORT: Readonly<Record<AgentRoleId, string>> = {
  coder: "Code",
  reviewer: "Rev",
  fixer: "Fix",
  planner: "Plan",
  release: "Rel",
};

const TONES: Readonly<Record<OrgLaneStatus, LaneTone>> = {
  streaming: "coding",
  reviewing: "reviewing",
  shipping: "shipping",
  idle: "idle",
  conflict: "conflict",
};

const WORDS: Readonly<Record<LaneTone, string>> = {
  coding: "coding",
  reviewing: "reviewing",
  shipping: "shipping",
  idle: "Idle · Prompt",
  conflict: "CONFLICT",
};

function kindFor(lane: OrgLaneSnapshot): LaneTileKind {
  if (lane.hasConflict || lane.status === "conflict") return "conflict";
  return lane.status === "idle" ? "idle" : "lane";
}

function laneFileText(kind: LaneTileKind, fileName: string): string {
  if (kind === "idle") return "";
  if (kind === "conflict") return fileName ? `Tap · ${fileName}` : "Tap to resolve";
  return fileName;
}

function buildTileAria(
  lane: OrgLaneSnapshot,
  kind: LaneTileKind,
  tone: LaneTone,
  pct: string,
  tier: ModelTierRole,
  seatRole: AgentRoleId | null,
): string {
  const laneNum = String(lane.laneIndex + 1);
  const roleChunk = seatRole === null ? "" : `, ${ROLE_FULL[seatRole]}, ${tierName(tier)} tier`;
  if (kind === "conflict") {
    return `Lane ${laneNum} merge conflict${roleChunk}. Tap to resolve.`;
  }
  if (kind === "idle") {
    return `Lane ${laneNum} idle${roleChunk}. Prompt ${lane.agentName}.`;
  }
  return `Lane ${laneNum}${roleChunk}, ${WORDS[tone]} ${lane.fileName}, ${pct} percent`;
}

/** One tile per lane, in lane order. */
export function laneTile(
  lane: OrgLaneSnapshot,
  role: ModelTierRole = "flagship",
  seat?: RoleSeatState,
): LaneTile {
  const kind = kindFor(lane);
  const tone: LaneTone = kind === "conflict" ? "conflict" : TONES[lane.status];
  const progress = Math.min(1, Math.max(0, Number.isFinite(lane.progress01) ? lane.progress01 : 0));
  const pct = String(Math.round(progress * 100));
  const laneNum = String(lane.laneIndex + 1);
  const effectiveTier = seat?.tier ?? role;
  const seatRole = seat?.role ?? null;
  const iconId: `tier-${ModelTierRole}` = `tier-${effectiveTier}`;
  return {
    key: lane.laneId,
    laneIndex: lane.laneIndex,
    kind,
    tone,
    iconId,
    seatId: seat?.seatId ?? null,
    seatRole,
    roleIconId: seatRole === null ? null : ROLE_ICONS[seatRole],
    roleFull: seatRole === null ? "" : ROLE_FULL[seatRole],
    roleShort: seatRole === null ? "" : ROLE_SHORT[seatRole],
    agent: `Lane ${laneNum}`,
    statusWord: WORDS[tone],
    file: laneFileText(kind, lane.fileName),
    progress: progress.toFixed(3),
    ariaLabel: buildTileAria(lane, kind, tone, pct, effectiveTier, seatRole),
  };
}

export function buildLaneTiles(state: GameState): readonly LaneTile[] {
  const activeRole = tierOf(state.model.activeModelId);
  const enabledSeats = selectAgentOrgView(state).seats.filter((seat) => seat.enabled);
  return getOrgLanesSnapshot(state)
    .slice(0, MAX_ORG_TILES)
    .map((lane, index) => laneTile(lane, activeRole, enabledSeats[index]));
}
