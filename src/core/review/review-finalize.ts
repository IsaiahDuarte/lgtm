import { BUG_TYPES } from "../content/bugs";
import { DOPAMINE_TUNING } from "../content/dopamine-tuning";
import type { BugType, CodeLine, EditorHunk } from "../domain-types";
import { checkMilestones } from "../economy/milestones";
import { maybeAutoCommit } from "../editor/commit";
import { breakShipCombo, resolveAcceptDopamine } from "../editor/dopamine";
import type { DomainEvent } from "../events";
import { advanceChallengeOnReview } from "../events/challenges";
import { effectiveHunkCreditExact, hunkCreditForAccept } from "../formulas";
import { eagleEyeCatchBountyDollars, hasSeniorPerfReview } from "../formulas-v1";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { mergeResult } from "../step-result";
import type { StepResult } from "../step-result";
import { addDollars, addHunkCount, addXp, dollars, hunkCount, xp } from "../units";
import type { Dollars, HunkCount, Tokens, Xp } from "../units";

/** Options for finalizing a reviewed or skimmed editor hunk. */
export interface FinalizeReviewOptions {
  readonly xpEarned: Xp;
  readonly caughtBugType: BugType | null;
  readonly events: readonly DomainEvent[];
  readonly resetEagleStreak?: boolean;
  readonly preserveLgtmStreak?: boolean;
  readonly tokensSpent?: Tokens;
  readonly overrideBountyDollars?: Dollars;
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
  preserveLgtmStreak: boolean,
): GameState["stats"] {
  const eagleEyeStreak = nextEagleStreak(stats.eagleEyeStreak, caughtBug, resetEagleStreak);
  return {
    ...stats,
    hunksAccepted: stats.hunksAccepted + 1,
    hunksReviewed: stats.hunksReviewed + 1,
    lgtmStreak: preserveLgtmStreak ? stats.lgtmStreak : 0,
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
  bountyDollars: Dollars,
  creditGranted: HunkCount,
  opts: FinalizeReviewOptions,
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
        creditGranted,
      ),
    },
    stats: buildReviewedStats(
      replaced.stats,
      xpEarned,
      opts.caughtBugType !== null,
      opts.resetEagleStreak === true,
      opts.preserveLgtmStreak === true,
    ),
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

function resolveReviewDopamineOutcome(
  state: GameState,
  updatedHunk: EditorHunk,
  opts: FinalizeReviewOptions,
) {
  const reviewCritChance = DOPAMINE_TUNING.crit.reviewChance;
  if (opts.caughtBugType !== null) {
    const catchBounty = opts.overrideBountyDollars ?? eagleEyeCatchBountyDollars(state);
    return resolveAcceptDopamine(state, updatedHunk.id, catchBounty, true, reviewCritChance);
  }
  if (updatedHunk.bug === null) {
    const baseBounty = opts.overrideBountyDollars ?? dollars(0);
    return resolveAcceptDopamine(state, updatedHunk.id, baseBounty, true, reviewCritChance);
  }
  const broken = breakShipCombo(state);
  return {
    state: broken.state,
    totalBountyDollars: dollars(0),
    bonusXp: xp(0),
    creditGranted: hunkCount(
      hunkCreditForAccept(effectiveHunkCreditExact(broken.state), broken.state.stats.hunksAccepted),
    ),
    events: broken.events,
  };
}

/** Finalizes a reviewed/skimmed/auto-scanned hunk: awards XP + catch cash bounty, combo, crits, and credit. */
export function finalizeReviewedHunk(
  state: GameState,
  updatedHunk: EditorHunk,
  opts: FinalizeReviewOptions,
): StepResult {
  const dopamine = resolveReviewDopamineOutcome(state, updatedHunk, opts);
  const totalXp = addXp(opts.xpEarned, dopamine.bonusXp);
  const next = applyReviewedHunkState(
    dopamine.state,
    updatedHunk,
    totalXp,
    dopamine.totalBountyDollars,
    dopamine.creditGranted,
    opts,
  );
  const acceptEvent: DomainEvent = {
    type: "HunkAccepted",
    hunkId: updatedHunk.id,
    viaLgtm: false,
    hadBug: updatedHunk.bug !== null,
    bountyDollars: dopamine.totalBountyDollars,
    ...(opts.tokensSpent !== undefined ? { tokensSpent: opts.tokensSpent } : {}),
  };
  return runReviewedFollowups(
    next,
    [...opts.events, ...dopamine.events, acceptEvent],
    opts.caughtBugType,
    opts.xpEarned,
    updatedHunk.bug === null,
  );
}
