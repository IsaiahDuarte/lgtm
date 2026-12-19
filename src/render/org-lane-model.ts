/**
 * Pure Era 3 Org Map lane model (spec §3.3.2): `getOrgLanesSnapshot` lanes (max 8) as tiles. Most
 * tiles are read-only; a conflict tile is the `CONFLICT · tap to resolve` button and an idle tile is
 * the `Idle · Prompt` key (`Prompt { laneIndex }`). DOM-free.
 */
import { tierName } from "../core/content/brand";
import { tierOf } from "../core/content/model-tiers";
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
  conflict: "CONFLICT · tap to resolve",
};

function kindFor(lane: OrgLaneSnapshot): LaneTileKind {
  if (lane.hasConflict || lane.status === "conflict") return "conflict";
  return lane.status === "idle" ? "idle" : "lane";
}

/** One tile per lane, in lane order. */
export function laneTile(lane: OrgLaneSnapshot): LaneTile {
  const kind = kindFor(lane);
  const tone: LaneTone = kind === "conflict" ? "conflict" : TONES[lane.status];
  const progress = Math.min(1, Math.max(0, Number.isFinite(lane.progress01) ? lane.progress01 : 0));
  const pct = String(Math.round(progress * 100));
  const words: Readonly<Record<LaneTileKind, string>> = {
    lane: `${lane.agentName} ${WORDS[tone]} ${lane.fileName}, ${pct} percent`,
    conflict: `Lane ${String(lane.laneIndex + 1)} merge conflict. Tap to resolve.`,
    idle: `Lane ${String(lane.laneIndex + 1)} idle. Prompt ${lane.agentName}.`,
  };
  return {
    key: lane.laneId,
    laneIndex: lane.laneIndex,
    kind,
    tone,
    agent: lane.agentName,
    statusWord: WORDS[tone],
    file: kind === "idle" ? "" : lane.fileName,
    progress: progress.toFixed(3),
    ariaLabel: words[kind],
  };
}

export function buildLaneTiles(state: GameState): readonly LaneTile[] {
  const shortTier = tierName(tierOf(state.model.activeModelId));
  return getOrgLanesSnapshot(state)
    .slice(0, MAX_ORG_TILES)
    .map((lane) => {
      const tile = laneTile({ ...lane, agentName: shortTier });
      if (tile.kind !== "conflict") return tile;
      return {
        ...tile,
        statusWord: "CONFLICT",
        file: tile.file ? `Tap · ${tile.file}` : "Tap to resolve",
      };
    });
}
