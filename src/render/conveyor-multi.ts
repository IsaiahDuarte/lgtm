/**
 * Era 2+ multi-PR conveyor (spec §3.2.2): besides the focused stub, up to two more in-flight PRs ride
 * the track as quiet ghost stubs (`span.cv-ghost`; a narrow conveyor shows one, CSS hides the
 * second), so the foreman sees the pipeline fill up. Era 1 keeps the single stub + `+N` pill.
 */
import { getActivePrStageSnapshot } from "../core/selectors/stage-selectors";
import type { ConveyorPrStub } from "../core/selectors/stage-selectors";
import { selectEraState } from "../core/selectors/v6-selectors";
import type { GameState } from "../core/state";
import { el, writeAttr, writeHidden, writeStyle, writeText } from "./dom";
import { PROD_STATION } from "./conveyor-model";

export const MAX_GHOST_STUBS = 2;

const STAGE_STATION: Readonly<Record<ConveyorPrStub["stage"], number>> = {
  ci: 0,
  review: 1,
  merge: 2,
  deploy: 3,
};

export interface GhostStub {
  readonly label: string;
  /** 0..1 position along the track. */
  readonly at: number;
  readonly isWarning: boolean;
}

/** The ghost stubs to draw for the current state (none in Era 1). */
export function buildGhostStubs(state: GameState): readonly GhostStub[] {
  if (selectEraState(state).era === "junior") return [];
  const snapshot = getActivePrStageSnapshot(state);
  return snapshot.conveyor
    .filter((stub) => stub.prId !== snapshot.focusedPrId)
    .slice(0, MAX_GHOST_STUBS)
    .map((stub) => {
      const station = STAGE_STATION[stub.stage] + Math.min(1, Math.max(0, stub.progress01)) * 0.5;
      return {
        label: `#${String(stub.ticketNumber)}`,
        at: Math.min(PROD_STATION, station) / PROD_STATION,
        isWarning: stub.hasKnownIssue,
      };
    });
}

/** Pooled ghost-stub nodes inside `.cv-track` (fixed pool of 2: no per-frame node churn). */
export class ConveyorGhosts {
  private readonly nodes: readonly HTMLSpanElement[];

  constructor(track: HTMLElement) {
    this.nodes = Array.from({ length: MAX_GHOST_STUBS }, () => {
      const node = el("span", "cv-ghost num");
      node.hidden = true;
      return node;
    });
    track.append(...this.nodes);
  }

  update(state: GameState): void {
    const ghosts = buildGhostStubs(state);
    this.nodes.forEach((node, index) => {
      const ghost = ghosts[index];
      writeHidden(node, ghost === undefined);
      if (ghost === undefined) return;
      writeText(node, ghost.label);
      writeStyle(node, "--at", ghost.at.toFixed(4));
      writeAttr(node, "data-warn", ghost.isWarning ? "true" : null);
    });
  }
}
