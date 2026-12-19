/**
 * Pure model of the 4-slot CI → Review → Merge → Deploy → Prod conveyor under the code: ONE focused
 * PR stub (core's `focusedPrId`) riding the track, a `+N` pill for other PRs in flight, a warning
 * state + 1-tap Fix CTA when the focused PR bounced, and the brief "Shipped" parking at Prod.
 * Copy (status + spoken label) comes from the PR strip model. DOM-free (runs in Vitest).
 */
import type { Command } from "../core/commands";
import { CORE_TUNING } from "../core/content/events";
import type { PipelineStage, PullRequest } from "../core/domain-types";
import type { ConveyorPrStub } from "../core/selectors/stage-selectors";
import { getActivePrStageSnapshot } from "../core/selectors/stage-selectors";
import type { GameState } from "../core/state";
import { buildPrStrip } from "./pr-strip-model";
import type { ShippedPr } from "./pr-strip-model";

/** Track stations, left to right; index 4 is Prod (the ship flash + user burst). */
export const CONVEYOR_STATIONS = ["CI", "Review", "Merge", "Deploy", "Prod"] as const;
export const PROD_STATION = 4;

const STATION_INDEX: Readonly<Record<PipelineStage, number>> = {
  ci: 0,
  review: 1,
  merge: 2,
  deploy: 3,
};

export type ConveyorStubState = "moving" | "waiting" | "bounced" | "shipped";

export interface ConveyorStub {
  readonly prId: string;
  readonly label: string;
  /** Station the stub sits at (0..4). */
  readonly station: number;
  /** 0..1 fill of the segment towards the next station. */
  readonly progress01: number;
  readonly state: ConveyorStubState;
}

export interface ConveyorCta {
  readonly label: string;
  readonly command: Command;
  /** Shown but not pressable (a bounced PR while tokens dip below the fix cost). */
  readonly disabled: boolean;
}

export interface ConveyorModel {
  readonly stub: ConveyorStub | null;
  readonly extraCount: number;
  readonly status: string;
  readonly cta: ConveyorCta | null;
  readonly ariaLabel: string;
}

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

function stubState(pr: PullRequest, stub: ConveyorPrStub): ConveyorStubState {
  if (stub.hasKnownIssue && pr.status === "bounced") return "bounced";
  return pr.status === "waiting_manual" ? "waiting" : "moving";
}

/**
 * The 1-tap fix on a bounced stub (shown even when the dock offers it too: it is the stub's own CTA).
 * It stays mounted for the whole bounce and only greys out while tokens dip below the fix cost, so an
 * agent auto-prompt burning tokens never blinks it in and out.
 */
function fixCta(state: GameState, pr: PullRequest): ConveyorCta | null {
  if (pr.status !== "bounced") return null;
  const label = pr.bounce?.isFlaky === true ? "Retry" : "Fix";
  const disabled = state.currencies.tokens < CORE_TUNING.pipeline.bouncedPrFixTokenCost;
  return { label, command: { type: "FixBouncedPr", prId: pr.id }, disabled };
}

function focusedPair(state: GameState): { pr: PullRequest; stub: ConveyorPrStub } | null {
  const snapshot = getActivePrStageSnapshot(state);
  const stub = snapshot.conveyor.find((item) => item.prId === snapshot.focusedPrId);
  const pr = state.pipeline.pullRequests.find((item) => item.id === snapshot.focusedPrId);
  return stub && pr ? { pr, stub } : null;
}

function shippedModel(shipped: ShippedPr, state: GameState): ConveyorModel | null {
  const strip = buildPrStrip(
    { ...state, pipeline: { ...state.pipeline, pullRequests: [] } },
    shipped,
  );
  if (strip === null) return null;
  const label = strip.heading.replace(/^Shipped PR /, "");
  return {
    stub: { prId: shipped.prId, label, station: PROD_STATION, progress01: 1, state: "shipped" },
    extraCount: 0,
    status: strip.status,
    cta: null,
    ariaLabel: strip.ariaLabel,
  };
}

/** Conveyor contents: the focused in-flight PR, else the brief shipped stub, else an idle track. */
export function buildConveyor(state: GameState, shipped: ShippedPr | null): ConveyorModel {
  const pair = focusedPair(state);
  if (pair === null) {
    const parked = shipped ? shippedModel(shipped, state) : null;
    return (
      parked ?? { stub: null, extraCount: 0, status: "", cta: null, ariaLabel: "No PR in flight" }
    );
  }
  const strip = buildPrStrip(state, null);
  const kind = stubState(pair.pr, pair.stub);
  const stripCta = strip?.action ? { ...strip.action, disabled: false } : null;
  const cta = fixCta(state, pair.pr) ?? stripCta;
  return {
    stub: {
      prId: pair.pr.id,
      label: `#${String(pair.stub.ticketNumber)}`,
      station: STATION_INDEX[pair.stub.stage],
      progress01: clamp01(pair.stub.progress01),
      state: kind,
    },
    extraCount: Math.max(0, state.pipeline.pullRequests.length - 1),
    status: (strip?.status ?? "").replace(/ — tap .+ below$/, ""),
    cta,
    ariaLabel: strip?.ariaLabel ?? `PR #${String(pair.stub.ticketNumber)}`,
  };
}

export interface ConveyorActionSignals {
  readonly hasVibeCta?: boolean;
  readonly hasVibeReel?: boolean;
  readonly hasJackpot?: boolean;
}

/** True only when a player action (Fix/Retry/Merge/Vibe CTA) or reveal reel needs the conveyor bar. */
export function hasConveyorAction(
  model: ConveyorModel,
  signals: ConveyorActionSignals = {},
): boolean {
  return (
    model.cta !== null ||
    signals.hasVibeCta === true ||
    signals.hasVibeReel === true ||
    signals.hasJackpot === true
  );
}
