/**
 * V4.2 line-by-line review verbs for the hunk under judgement. A pending hunk offers `LGTM +$X`
 * (Space: instant cash, streak chip) beside `Review +XP · -1 ◆` (R). The first Review tap pays the
 * token once and every tap — Space, R or the big key — dispatches `ReviewStepLine`, so the cursor
 * walks the diff one step at a time while the key fills (`Review 2/5`); `LGTM +$X` stays beside it
 * as a bailout. Nobody hunts code lines with a finger. DOM-free so it runs in Vitest (node).
 */
import type { Command } from "../core/commands";
import type { EditorHunk } from "../core/domain-types";
import type { DerivedStatsSnapshot } from "../core/selectors/selectors";
import { getDerivedStats } from "../core/selectors/selectors";
import type { GameState } from "../core/state";
import type { DockPrimary, DockSecondary } from "./dock-types";
import { dockPrimary, runCommands, tokenCostText } from "./dock-types";
import { compactDollars } from "./objective-model";

/** Keyboard key for Review (and, while reviewing, a second key that steps the next line). */
export const REVIEW_KEY = "R";

/** Streak length at which the LGTM key shows its cash multiplier chip. */
const STREAK_CHIP_MIN = 2;

/** The primary + secondary pair for the active hunk. */
export interface HunkVerbs {
  readonly primary: DockPrimary;
  readonly secondary: DockSecondary | null;
}

/** `×1.2` once the LGTM streak is ≥ 2 hunks and actually pays a bonus; null otherwise. */
export function streakChip(derived: DerivedStatsSnapshot): string | null {
  if (derived.lgtmStreak < STREAK_CHIP_MIN || derived.lgtmStreakMultiplier <= 1) return null;
  return `×${derived.lgtmStreakMultiplier.toFixed(1)}`;
}

/** Lines checked so far and the line count, clamped to the hunk. */
export function reviewProgress(hunk: EditorHunk): {
  readonly checked: number;
  readonly total: number;
} {
  const total = hunk.lines.length;
  return { checked: Math.max(0, Math.min(total, hunk.reviewedLines ?? 0)), total };
}

function lgtmCommand(hunk: EditorHunk): Command {
  return { type: "AcceptHunk", hunkId: hunk.id };
}

function stepCommand(hunk: EditorHunk): Command {
  return { type: "ReviewStepLine", hunkId: hunk.id };
}

function lgtmPrimary(hunk: EditorHunk, derived: DerivedStatsSnapshot): DockPrimary {
  const reward = `+${compactDollars(derived.lgtmBountyDollars)}`;
  const streak = streakChip(derived);
  return dockPrimary("lgtm", "LGTM", "Instant cash", runCommands([lgtmCommand(hunk)]), {
    reward,
    streak,
  });
}

function reviewSecondary(
  hunk: EditorHunk,
  state: GameState,
  derived: DerivedStatsSnapshot,
): DockSecondary {
  const cost = derived.reviewTokenCost;
  const canAfford = state.currencies.tokens >= cost;
  const need = `Need ${String(Math.ceil(cost))} ◆`;
  const sub = canAfford ? tokenCostText(cost) : need;
  const spokenCost = cost <= 0 ? "free" : `costs ${String(Math.ceil(cost))} token once`;
  const ariaLabel = canAfford
    ? `Review +XP, ${spokenCost}. Checks the change line by line`
    : `Review +XP. ${need}`;
  return {
    focus: "review",
    hunkId: hunk.id,
    label: "Review",
    reward: "+XP",
    sub,
    key: REVIEW_KEY,
    ariaLabel,
    command: canAfford ? stepCommand(hunk) : null,
  };
}

function stepSub(linesPerTap: number): string {
  return linesPerTap > 1 ? `Tap: check next ${String(linesPerTap)} lines` : "Tap: check next line";
}

function reviewingPrimary(hunk: EditorHunk, derived: DerivedStatsSnapshot): DockPrimary {
  const { checked, total } = reviewProgress(hunk);
  const label = `Review ${String(checked)}/${String(total)}`;
  const progress = total > 0 ? checked / total : 0;
  return dockPrimary(
    "reviewing",
    label,
    stepSub(derived.linesPerReviewTap),
    runCommands([stepCommand(hunk)]),
    {
      reward: "+XP",
      progress,
    },
  );
}

function bailoutSecondary(hunk: EditorHunk, derived: DerivedStatsSnapshot): DockSecondary {
  const reward = `+${compactDollars(derived.lgtmBountyDollars)}`;
  return {
    focus: "lgtm",
    hunkId: hunk.id,
    label: "LGTM",
    reward,
    sub: "Ship the rest",
    key: null,
    ariaLabel: `LGTM ${reward}. Ship the rest now without checking`,
    command: lgtmCommand(hunk),
  };
}

/** The dock verbs for the hunk under judgement (pending, auto-scanned or mid-review). */
export function buildHunkVerbs(state: GameState, hunk: EditorHunk): HunkVerbs {
  const derived = getDerivedStats(state);
  if (hunk.status === "reviewing") {
    return { primary: reviewingPrimary(hunk, derived), secondary: bailoutSecondary(hunk, derived) };
  }
  const secondary = hunk.reviewedByPlayer ? null : reviewSecondary(hunk, state, derived);
  return { primary: lgtmPrimary(hunk, derived), secondary };
}
