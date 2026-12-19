/**
 * Pure Era 3 Org Map lane model (spec §3.3.2): `getOrgLanesSnapshot` lanes (max 8) as tiles. Most
 * tiles are read-only; a conflict tile is the `CONFLICT` action button and an idle tile is
 * the `Idle · Prompt` key (`Prompt { laneIndex }`). Tiles show the tier emblem + `Lane N` instead
 * of repeating the truncated agent name (the ops strip already names the active agent). DOM-free.
 */
import { tierOf } from "../core/content/model-tiers";
import type { ModelTierRole } from "../core/content/schemas";
import { getOrgLanesSnapshot } from "../core/selectors/v6-selectors";
import type { OrgLaneSnapshot, OrgLaneStatus } from "../core/selectors/v6-selectors";
import type { GameState } from "../core/state";

export const MAX_ORG_TILES = 8;

export type LaneTileKind = "lane" | "conflict" | "idle";
export type LaneTone = "coding" | "reviewing" | "conflict" | "shipping" | "idle";

export interface LaneTile {
  readonly key: string;
  readonly laneIndex: number;
  readonly kind: LaneTileKind;
  readonly tone: LaneTone;
  readonly iconId: `tier-${ModelTierRole}`;
  readonly agent: string;
  readonly statusWord: string;
  readonly file: string;
  /** `0.000`–`1.000` for the progress bar's `scaleX`. */
  readonly progress: string;
  readonly ariaLabel: string;
}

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

/** One tile per lane, in lane order. */
export function laneTile(lane: OrgLaneSnapshot, role: ModelTierRole = "flagship"): LaneTile {
  const kind = kindFor(lane);
  const tone: LaneTone = kind === "conflict" ? "conflict" : TONES[lane.status];
  const progress = Math.min(1, Math.max(0, Number.isFinite(lane.progress01) ? lane.progress01 : 0));
  const pct = String(Math.round(progress * 100));
  const laneNum = String(lane.laneIndex + 1);
  const iconId: `tier-${ModelTierRole}` = `tier-${role}`;
  const words: Readonly<Record<LaneTileKind, string>> = {
    lane: `Lane ${laneNum} ${WORDS[tone]} ${lane.fileName}, ${pct} percent`,
    conflict: `Lane ${laneNum} merge conflict. Tap to resolve.`,
    idle: `Lane ${laneNum} idle. Prompt ${lane.agentName}.`,
  };
  return {
    key: lane.laneId,
    laneIndex: lane.laneIndex,
    kind,
    tone,
    iconId,
    agent: `Lane ${laneNum}`,
    statusWord: WORDS[tone],
    file: laneFileText(kind, lane.fileName),
    progress: progress.toFixed(3),
    ariaLabel: words[kind],
  };
}

export function buildLaneTiles(state: GameState): readonly LaneTile[] {
  const role = tierOf(state.model.activeModelId);
  return getOrgLanesSnapshot(state)
    .slice(0, MAX_ORG_TILES)
    .map((lane) => laneTile(lane, role));
}
