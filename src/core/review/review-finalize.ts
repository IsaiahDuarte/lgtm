import { BUG_TYPES } from "../content/bugs";
import type { BugType, CodeLine, EditorHunk } from "../domain-types";
import { checkMilestones } from "../economy/milestones";
import { maybeAutoCommit } from "../editor/commit";
import type { DomainEvent } from "../events";
import { advanceChallengeOnReview } from "../events/challenges";
import { hunkAcceptBountyDollars } from "../formulas";
import { hasSeniorPerfReview } from "../formulas-v1";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { mergeResult } from "../step-result";
import type { StepResult } from "../step-result";
import { addDollars, addHunkCount, addXp, hunkCount } from "../units";
import type { Tokens, Xp } from "../units";

/** Options for finalizing a reviewed or skimmed editor hunk. */
export interface FinalizeReviewOptions {
  readonly xpEarned: Xp;
  readonly caughtBugType: BugType | null;
  readonly events: readonly DomainEvent[];
  readonly resetEagleStreak?: boolean;
  readonly tokensSpent?: Tokens;
}

/** Replaces the buggy line in a hunk with its clean twin. */
export function fixHunkLine(lines: readonly CodeLine[], lineIndex: number): readonly CodeLine[] {
  return lines.map((line, idx) => {
    if (idx !== lineIndex) return line;
    return {
      lineNumber: line.lineNumber,
      kind: line.fixedKind ?? line.kind,
      text: line.fixedText ?? line.text,
    };
  });
}

/** Replaces a single hunk by ID inside state.editor.hunks. */
export function replaceHunk(state: GameState, updated: EditorHunk): GameState {
  return {
    ...state,
    editor: {
      ...state.editor,
      hunks: state.editor.hunks.map((item) => (item.id === updated.id ? updated : item)),
    },
  };
}

/** Returns true if the player has unlocked spotting this bug category in the current act. */
export function canPlayerSpotBug(state: GameState, bugType: BugType): boolean {
  if (state.clock.act === 1) return true;
  if (BUG_TYPES[bugType].requiresSeniorReview) return hasSeniorPerfReview(state);
  return true;
}

function nextEagleStreak(current: number, caughtBug: boolean, resetStreak: boolean): number {
  if (caughtBug) return current + 1;
  return resetStreak ? 0 : current;
}

function buildReviewedStats(
  stats: GameState["stats"],
  xpEarned: Xp,
  caughtBug: boolean,
  resetEagleStreak: boolean,
): GameState["stats"] {
  const eagleEyeStreak = nextEagleStreak(stats.eagleEyeStreak, caughtBug, resetEagleStreak);
  return {
    ...stats,
    hunksAccepted: stats.hunksAccepted + 1,
    hunksReviewed: stats.hunksReviewed + 1,
    lgtmStreak: 0,
    eagleEyeStreak,
    maxEagleEyeStreak: Math.max(stats.maxEagleEyeStreak, eagleEyeStreak),
    bugsCaughtByReview: stats.bugsCaughtByReview + (caughtBug ? 1 : 0),
    lifetimeXp: addXp(stats.lifetimeXp, xpEarned),
  };
}

function applyReviewedHunkState(
  state: GameState,
  updatedHunk: EditorHunk,
  xpEarned: Xp,
  bountyDollars: ReturnType<typeof hunkAcceptBountyDollars>,
  caughtBug: boolean,
  resetEagleStreak: boolean,
): GameState {
  const replaced = replaceHunk(state, updatedHunk);
  return {
    ...replaced,
    currencies: {
      ...replaced.currencies,
      dollars: addDollars(replaced.currencies.dollars, bountyDollars),
      xp: addXp(replaced.currencies.xp, xpEarned),
    },
    editor: {
      ...replaced.editor,
      hunksAcceptedSinceLastCommit: addHunkCount(
        replaced.editor.hunksAcceptedSinceLastCommit,
        hunkCount(1),
      ),
    },
    stats: buildReviewedStats(replaced.stats, xpEarned, caughtBug, resetEagleStreak),
  };
}

function maybeTriggerFirstBugCaught(state: GameState, bugType: BugType, xpEarned: Xp): StepResult {
  if (state.stats.bugsCaughtByReview !== 1) return { state, events: [] };
  return triggerSquawk(state, { kind: "first_bug_caught" }, { bugType, xp: xpEarned });
}

function runReviewedFollowups(
  state: GameState,
  events: readonly DomainEvent[],
  bugType: BugType | null,
  xpEarned: Xp,
  clean: boolean,
): StepResult {
  const sq =
    bugType !== null
      ? mergeResult(events, maybeTriggerFirstBugCaught(state, bugType, xpEarned))
      : { state, events };
  const chal = mergeResult(sq.events, advanceChallengeOnReview(sq.state, bugType !== null, clean));
  const ms = mergeResult(chal.events, checkMilestones(chal.state));
  return mergeResult(ms.events, maybeAutoCommit(ms.state));
}

/** Finalizes a reviewed or skimmed hunk: pays review bounty + XP, advances challenges, milestones, and auto-commit. */
export function finalizeReviewedHunk(
  state: GameState,
  updatedHunk: EditorHunk,
  opts: FinalizeReviewOptions,
): StepResult {
  const caughtBug = opts.caughtBugType !== null;
  const bountyDollars = hunkAcceptBountyDollars(state, false);
  const next = applyReviewedHunkState(
    state,
    updatedHunk,
    opts.xpEarned,
    bountyDollars,
    caughtBug,
    opts.resetEagleStreak === true,
  );
  const acceptEvent: DomainEvent = {
    type: "HunkAccepted",
    hunkId: updatedHunk.id,
    viaLgtm: false,
    hadBug: updatedHunk.bug !== null,
    bountyDollars,
    ...(opts.tokensSpent !== undefined ? { tokensSpent: opts.tokensSpent } : {}),
  };
  return runReviewedFollowups(
    next,
    [...opts.events, acceptEvent],
    opts.caughtBugType,
    opts.xpEarned,
    updatedHunk.bug === null,
  );
}
