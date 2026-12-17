/**
 * Pure model of the 1-step review choice beside LGTM: the `Review` secondary names its benefit and
 * cost up front (`1.0s · +XP · 60%`), then shows `Scanning…` with a 0..1 fill while the
 * dock's timed scan runs. DOM-free so it runs in Vitest (node).
 */
import type { EditorHunk } from "../core/domain-types";
import { getDerivedStats } from "../core/selectors/selectors";
import type { GameState } from "../core/state";
import { compactDollars, hunkAcceptBounty } from "./objective-model";

const MS_PER_SECOND = 1000;
const PERCENT = 100;

/** Shortcut that starts (or, mid-scan, ignores) a Review scan. */
export const REVIEW_KEY = "R";

/** A running scan as the dock renders it: which hunk and how far along (0..1). */
export interface ScanSnapshot {
  readonly hunkId: string;
  readonly progress: number;
}

/** The secondary dock button: `Review` (idle) or `Scanning…` (with progress). */
export interface DockSecondary {
  readonly hunkId: string;
  readonly label: string;
  readonly sub: string;
  readonly key: string;
  readonly ariaLabel: string;
  /** 0..1 scan fill while scanning; null when idle. */
  readonly progress: number | null;
}

/** How long a Review scan takes right now (Speed Reading shortens it), in ms. */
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

function scanFacts(state: GameState): { readonly secs: string; readonly pct: string } {
  const stats = getDerivedStats(state);
  const pct = `${String(Math.round(stats.skimAccuracy * PERCENT))}%`;
  return { secs: `${stats.skimDurationSec.toFixed(1)}s`, pct };
}

/** `1.0s · +XP · 60%`: scan time, payout and catch rate, on one line even at 360px. */
export function reviewSub(state: GameState): string {
  const { secs, pct } = scanFacts(state);
  return `${secs} · +XP · ${pct}`;
}

/** Spoken twin of `reviewSub` that names the units: `1.0s scan, +XP, 60% catch chance`. */
export function reviewSpoken(state: GameState): string {
  const { secs, pct } = scanFacts(state);
  return `${secs} scan, +XP, ${pct} catch chance`;
}

/** `+$1 · Instant`: LGTM pays now with no scan (the contrast to Review's scan time), on one line. */
export function lgtmSub(state: GameState): string {
  return `+${compactDollars(hunkAcceptBounty(state))} · Instant`;
}

function idleSecondary(state: GameState, hunk: EditorHunk): DockSecondary {
  const label = hunk.status === "reviewing" ? "Scan" : "Review";
  const sub = reviewSub(state);
  return {
    hunkId: hunk.id,
    label,
    sub,
    key: REVIEW_KEY,
    ariaLabel: `${label}. ${reviewSpoken(state)}`,
    progress: null,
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
  };
}

/** The Review / Scanning… secondary for the hunk under judgement (null when nothing is judged). */
export function buildReviewSecondary(
  state: GameState,
  hunk: EditorHunk | undefined,
  scan: ScanSnapshot | null,
): DockSecondary | null {
  if (!hunk) return null;
  if (scan?.hunkId === hunk.id) return scanningSecondary(hunk, scan.progress);
  return idleSecondary(state, hunk);
}
