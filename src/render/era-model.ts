/**
 * Pure Three-Era Visual Morph model (spec §3.0): which era the playfield shows, which live
 * transition (if any) a frame should play, and the promotion-morph beat schedule. A loaded mid-act
 * save (no previous era) always snaps with no animation. DOM-free.
 */
import type { DomainEvent } from "../core/events";
import { selectEraState } from "../core/selectors/v6-selectors";
import type { EraKind } from "../core/selectors/v6-selectors";
import type { GameState } from "../core/state";

export type EraTransition = "promote" | "reorg" | "converge";

export type MorphBeat = "freeze" | "collapse" | "ops" | "agents" | "feed";

export interface MorphStep {
  readonly beat: MorphBeat;
  readonly atMs: number;
  /** `data-morph` value at this beat (`1` until the feed fills, then `2`). */
  readonly phase: "1" | "2";
}

/** Act 1→2 promotion beats (spec §3.2.1); the morph ends at `PROMOTE_MS`. */
export const PROMOTE_STEPS: readonly MorphStep[] = [
  { beat: "freeze", atMs: 0, phase: "1" },
  { beat: "collapse", atMs: 600, phase: "1" },
  { beat: "ops", atMs: 1400, phase: "1" },
  { beat: "agents", atMs: 2600, phase: "1" },
  { beat: "feed", atMs: 3800, phase: "2" },
];
export const PROMOTE_MS = 5000;
/** Era 2→3 re-org length (spec §3.3.3). */
export const REORG_MS = 2400;
/** Finale convergence length (`--dur-converge`) and when the giant card fades in. */
export const CONVERGE_MS = 2400;
export const CONVERGE_CARD_AT_MS = 1500;
/** Reduced motion: static PROMOTED stamp / giant card time. */
export const REDUCED_STAMP_MS = 1200;
export const REDUCED_CARD_MS = 1000;

export const PROMOTED_LINE = "Promoted to Mid. The editor is now a PR feed.";
export const REORG_LINE = "Promoted to Senior. Your agents are an org now.";
export const CONVERGE_CARD_TEXT = "PR #10,482 · 10,482 files · +2,147,483 −0";

/** The era the playfield shows. */
export function eraFor(state: GameState): EraKind {
  return selectEraState(state).era;
}

function hasActAdvance(events: readonly DomainEvent[], to: number): boolean {
  return events.some((event) => event.type === "ActAdvanced" && event.to === to);
}

/**
 * The live transition between two frames' eras: `promote` on a live `ActAdvanced` to act 2,
 * `reorg` on a live job hop / act 3 advance into the org era, `converge` when the finale starts.
 * `prev === null` (first frame, loaded save) never animates.
 */
export function eraTransition(
  prev: EraKind | null,
  next: EraKind,
  events: readonly DomainEvent[],
): EraTransition | null {
  if (prev === null || prev === next) return null;
  if (next === "finale") return "converge";
  if (next === "foreman" && prev === "junior" && hasActAdvance(events, 2)) return "promote";
  const isHop = events.some((event) => event.type === "JobHopCompleted");
  if (next === "org" && prev === "foreman" && (isHop || hasActAdvance(events, 3))) return "reorg";
  return null;
}
