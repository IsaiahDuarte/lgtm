/**
 * V4.2 line-by-line review verbs for the hunk under judgement. Both keys keep fixed sides so
 * mindless clicking never swaps buttons: `LGTM +$X` (Space) ALWAYS stays on the left, and
 * `Review +XP` (R) ALWAYS stays on the right — paying `1 ◆` on the first tap and filling in place
 * (`Review 2/5`) as each tap dispatches `ReviewStepLine`. DOM-free so it runs in Vitest (node).
 */
import type { Command } from "../core/commands";
import type { EditorHunk } from "../core/domain-types";
import type { DerivedStatsSnapshot } from "../core/selectors/selectors";
import { getDerivedStats } from "../core/selectors/selectors";
import { selectAct1AutomationView } from "../core/selectors/v9-selectors";
import type { GameState } from "../core/state";
import type { DockPrimary, DockSecondary } from "./dock-types";
import { dockPrimary, runCommands, tokenCostText } from "./dock-types";
import { compactDollars } from "./objective-model";
import { computeCollapsedReviewProgress } from "./v9-diff-risk";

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

/** Lines checked so far and the line count, using collapsed reviewable totals when active. */
export function reviewProgress(
  hunk: EditorHunk,
  collapsed = false,
): {
  readonly checked: number;
  readonly total: number;
} {
  if (collapsed && hunk.riskTag !== undefined) return computeCollapsedReviewProgress(hunk);
  const total = hunk.lines.length;
  return { checked: Math.max(0, Math.min(total, hunk.reviewedLines ?? 0)), total };
}

function lgtmCommand(hunk: EditorHunk): Command {
  return { type: "AcceptHunk", hunkId: hunk.id };
}

function stepCommand(hunk: EditorHunk): Command {
  return { type: "ReviewStepLine", hunkId: hunk.id };
}

function lgtmPrimary(
  hunk: EditorHunk,
  derived: DerivedStatsSnapshot,
  isMidReview: boolean,
): DockPrimary {
  const reward = `+${compactDollars(derived.lgtmBountyDollars)}`;
  const streak = streakChip(derived);
  const sub = isMidReview ? "Ship the rest" : "Instant cash";
  return dockPrimary("lgtm", "LGTM", sub, runCommands([lgtmCommand(hunk)]), {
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
    progress: null,
  };
}

function stepSub(linesPerTap: number): string {
  return linesPerTap > 1 ? `Next ${String(linesPerTap)} lines` : "Next line";
}

function reviewingSecondary(
  hunk: EditorHunk,
  derived: DerivedStatsSnapshot,
  collapsed: boolean,
): DockSecondary {
  const { checked, total } = reviewProgress(hunk, collapsed);
  const label = `Review ${String(checked)}/${String(total)}`;
  const sub = stepSub(derived.linesPerReviewTap);
  const progress = total > 0 ? checked / total : 0;
  return {
    focus: "reviewing",
    hunkId: hunk.id,
    label,
    reward: "+XP",
    sub,
    key: REVIEW_KEY,
    ariaLabel: `${label} +XP. ${sub}`,
    command: stepCommand(hunk),
    progress,
  };
}

/** The dock verbs for the hunk under judgement (LGTM always left, Review always right). */
export function buildHunkVerbs(state: GameState, hunk: EditorHunk): HunkVerbs {
  const derived = getDerivedStats(state);
  if (hunk.status === "reviewing") {
    const collapsed = selectAct1AutomationView(state).collapsedBoilerplateReview;
    return {
      primary: lgtmPrimary(hunk, derived, true),
      secondary: reviewingSecondary(hunk, derived, collapsed),
    };
  }
  const secondary = hunk.reviewedByPlayer ? null : reviewSecondary(hunk, state, derived);
  return { primary: lgtmPrimary(hunk, derived, false), secondary };
}
