/**
 * Pure model of the 1-step AI Review choice beside LGTM: the `AI Review` secondary names its
 * token cost, time and catch chance up front (`-1 ◆ · 1.0s · 60%`, or `Free · 1.0s · 60%` during
 * Golden Prompt, or `Need 1 ◆ · tap line free` when out of tokens), then shows `Scanning…` with a
 * 0..1 fill while the timed scan runs. DOM-free so it runs in Vitest (node).
 */
import type { EditorHunk } from "../core/domain-types";
import { getDerivedStats } from "../core/selectors/selectors";
import type { GameState } from "../core/state";
import { plural } from "./hunk-meta";
import { compactDollars } from "./objective-model";

const MS_PER_SECOND = 1000;
const PERCENT = 100;

/** Shortcut that starts (or, mid-scan, ignores) an AI Review scan. */
export const REVIEW_KEY = "R";

/** A running scan as the dock renders it: which hunk and how far along (0..1). */
export interface ScanSnapshot {
  readonly hunkId: string;
  readonly progress: number;
}

/** The secondary dock button: `AI Review` (idle, possibly token-disabled) or `Scanning…`. */
export interface DockSecondary {
  readonly hunkId: string;
  readonly label: string;
  readonly sub: string;
  readonly key: string;
  readonly ariaLabel: string;
  /** 0..1 scan fill while scanning; null when idle. */
  readonly progress: number | null;
  /** True when tokens are below `aiReviewTokenCost` (scan blocked; manual line tap stays free). */
  readonly disabled: boolean;
}

/** How long an AI Review scan takes right now (Speed Reading shortens it), in ms. */
export function scanDurationMs(state: GameState): number {
  return getDerivedStats(state).skimDurationSec * MS_PER_SECOND;
}

/** 0..1 progress of a scan that started at `startedAtMs` and lasts `durationMs`. */
export function scanProgress(startedAtMs: number, durationMs: number, nowMs: number): number {
  if (durationMs <= 0) return 1;
  return Math.min(1, Math.max(0, (nowMs - startedAtMs) / durationMs));
}

/** True while `hunk` can still be scanned (it is the one under judgement). */
export function isScannable(hunk: EditorHunk | undefined, hunkId: string): boolean {
  if (hunk?.id !== hunkId) return false;
  return hunk.status === "pending" || hunk.status === "reviewing";
}

/** True when the player has enough tokens to run AI Review right now. */
export function canAffordAiReview(state: GameState): boolean {
  return state.currencies.tokens >= getDerivedStats(state).aiReviewTokenCost;
}

interface ScanFacts {
  readonly cost: number;
  readonly affordable: boolean;
  readonly secs: string;
  readonly pct: string;
}

function scanFacts(state: GameState): ScanFacts {
  const stats = getDerivedStats(state);
  const cost = stats.aiReviewTokenCost;
  const pct = `${String(Math.round(stats.skimAccuracy * PERCENT))}%`;
  return {
    cost,
    affordable: state.currencies.tokens >= cost,
    secs: `${stats.skimDurationSec.toFixed(1)}s`,
    pct,
  };
}

/** `-1 ◆ · 1.0s · 60%` (or `Free · 1.0s · 60%`, or `Need 1 ◆ · tap line free`), on one line. */
export function reviewSub(state: GameState): string {
  const { cost, affordable, secs, pct } = scanFacts(state);
  if (!affordable) return `Need ${String(cost)} ◆ · tap line free`;
  const costText = cost <= 0 ? "Free" : `-${String(cost)} ◆`;
  return `${costText} · ${secs} · ${pct}`;
}

/** Spoken twin of `reviewSub` that names the units clearly for screen readers. */
export function reviewSpoken(state: GameState): string {
  const { cost, affordable, secs, pct } = scanFacts(state);
  if (!affordable) return `Need ${plural(cost, "token")}. Tap a buggy line for free.`;
  const costText = cost <= 0 ? "Free" : `Costs ${plural(cost, "token")}`;
  return `${costText}, ${secs} scan, ${pct} catch chance`;
}

/** `+$2 · Instant (2×)`: LGTM pays 2×+ cash now with 0 extra tokens (the contrast to AI Review). */
export function lgtmSub(state: GameState): string {
  const { lgtmBountyDollars } = getDerivedStats(state);
  const mult = state.stats.lgtmStreak >= 2 ? "2×+" : "2×";
  return `+${compactDollars(lgtmBountyDollars)} · Instant (${mult})`;
}

function idleSecondary(state: GameState, hunk: EditorHunk): DockSecondary {
  const label = hunk.status === "reviewing" ? "Scan" : "AI Review";
  const sub = reviewSub(state);
  return {
    hunkId: hunk.id,
    label,
    sub,
    key: REVIEW_KEY,
    ariaLabel: `${label}. ${reviewSpoken(state)}`,
    progress: null,
    disabled: !canAffordAiReview(state),
  };
}

function scanningSecondary(hunk: EditorHunk, progress: number): DockSecondary {
  const pct = `${String(Math.round(progress * PERCENT))}%`;
  return {
    hunkId: hunk.id,
    label: "Scanning…",
    sub: `Reading for bugs · ${pct}`,
    key: REVIEW_KEY,
    ariaLabel: `Scanning for bugs, ${pct}. Press LGTM to skip.`,
    progress,
    disabled: false,
  };
}

/** The AI Review / Scanning… secondary for the hunk under judgement (null when nothing is judged). */
export function buildReviewSecondary(
  state: GameState,
  hunk: EditorHunk | undefined,
  scan: ScanSnapshot | null,
): DockSecondary | null {
  if (!hunk) return null;
  if (scan?.hunkId === hunk.id) return scanningSecondary(hunk, scan.progress);
  return idleSecondary(state, hunk);
}
