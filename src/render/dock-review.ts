/**
 * F3-A single Review verb: beside LGTM the dock offers `Review +XP` (R) for a pending hunk the
 * player has not reviewed yet. Pressing it dispatches `StartReviewHunk`; the dock then shows
 * `Looks clean +XP` and the hunk's lines become tappable. No timed AI scan, no token cost.
 */
import type { Command } from "../core/commands";
import type { EditorHunk } from "../core/domain-types";

/** The single `Review` verb beside LGTM (R): starts a player review of the pending hunk. */
export interface DockSecondary {
  readonly hunkId: string;
  readonly label: string;
  readonly reward: string;
  readonly key: string;
  readonly ariaLabel: string;
  readonly command: Command;
}

/** Keyboard key for Review (and, while reviewing, for Looks clean). */
export const REVIEW_KEY = "R";

/**
 * F3-A: `Review +XP` beside LGTM only while the pending hunk has not been reviewed yet. An
 * auto-scanned hunk (`reviewedByPlayer`) or one already under review gets no secondary.
 */
export function buildReviewSecondary(hunk: EditorHunk | undefined): DockSecondary | null {
  if (hunk?.status !== "pending" || hunk.reviewedByPlayer) return null;
  return {
    hunkId: hunk.id,
    label: "Review",
    reward: "+XP",
    key: REVIEW_KEY,
    ariaLabel: "Review +XP. Read the change and tap the buggy line",
    command: { type: "StartReviewHunk", hunkId: hunk.id },
  };
}
