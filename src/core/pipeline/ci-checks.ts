import { assertNever } from "../assert";
import { ACT23_TUNING } from "../content/act23/tuning-act23";
import { BUG_TYPES } from "../content/bugs";
import { CORE_TUNING } from "../content/events";
import type { BugTypeDef } from "../content/schemas";
import type { BugCatcher, BugType, HunkBug, PrReviewer, PullRequest } from "../domain-types";
import {
  effectiveCiCoverage,
  hasUpgradeEffect,
  ownsPracticeCatcher,
  sumUpgradeEffect,
} from "../formulas";
import { effectiveReviewBotCatchRate, hasSeniorPerfReview } from "../formulas-v1";
import { getTicketDef } from "../progression/tickets";
import { drawFrom } from "../rng";
import type { RngState } from "../rng";
import type { GameState } from "../state";
import { ratio } from "../units";
import type { Seconds } from "../units";
import { classifyTicketRisk } from "../v9/risk-tags";

/** Returns true when Priya trusts the player enough to skip review on a boilerplate PR. */
export function doesPriyaSkipBoilerplatePr(state: GameState, ticketId: string): boolean {
  if (!state.v9.teach.priyaSkipsBoilerplate) return false;
  return classifyTicketRisk(getTicketDef(ticketId)) === "boilerplate";
}

/** Selects the reviewer assigned to a new PR (Priya in Act 1-2, Review Bot or none after she leaves). */
export function selectPrReviewer(state: GameState): PrReviewer {
  if (state.clock.act === 1) return "priya";
  if (state.clock.act === 2 && state.squawk.roster.priya !== "ooo") return "priya";
  return hasUpgradeEffect(state, "review_bot_catch_pct") ? "bot" : "none";
}

/** Returns the review stage duration matching the assigned reviewer. */
export function reviewDurationFor(reviewer: PrReviewer): Seconds {
  if (reviewer === "priya") return CORE_TUNING.pipeline.priyaReviewDurationSec;
  if (reviewer === "bot") return ACT23_TUNING.skills.reviewBotDurationSec;
  return ACT23_TUNING.skills.noReviewDurationSec;
}

/** Result of evaluating CI checks or code review against a pull request's bugs. */
export interface StageCheckResult {
  readonly rngState: RngState;
  readonly caughtBug: HunkBug | null;
  readonly bounceBugType: BugType | null;
  readonly caughtBy: BugCatcher | null;
  readonly isFlaky: boolean;
}

function caughtByPractices(state: GameState, bug: HunkBug): boolean {
  const def: BugTypeDef = BUG_TYPES[bug.bugType];
  return def.practiceCatchers.some((catcherId) => ownsPracticeCatcher(state, catcherId));
}

function rollStagingPerfCatch(
  state: GameState,
  rngState: RngState,
  bug: HunkBug,
): { readonly caught: boolean; readonly rngState: RngState } | null {
  if (bug.bugType !== "n_plus_one" || !hasUpgradeEffect(state, "practice_staging_env")) {
    return null;
  }
  const catchRate = ratio(sumUpgradeEffect(state, "practice_staging_env"));
  const roll = drawFrom(rngState, "ci", (rng) => rng.nextChance(catchRate));
  return { caught: roll.value, rngState: roll.rngState };
}

function rollCiBugCatch(
  state: GameState,
  rngState: RngState,
  bug: HunkBug,
  ciEnabled: boolean,
): { readonly caught: boolean; readonly rngState: RngState } {
  const def: BugTypeDef = BUG_TYPES[bug.bugType];
  if (def.ciCatch.mode === "always" || caughtByPractices(state, bug)) {
    return { caught: true, rngState };
  }
  const staging = rollStagingPerfCatch(state, rngState, bug);
  if (staging !== null) {
    return staging;
  }
  if (!ciEnabled) {
    return { caught: false, rngState };
  }
  if (def.ciSkillCatchEffect !== undefined && hasUpgradeEffect(state, def.ciSkillCatchEffect)) {
    return { caught: true, rngState };
  }
  switch (def.ciCatch.mode) {
    case "coverage": {
      const roll = drawFrom(rngState, "ci", (rng) => rng.nextChance(effectiveCiCoverage(state)));
      return { caught: roll.value, rngState: roll.rngState };
    }
    case "sometimes": {
      const chance = def.ciCatch.chance;
      const roll = drawFrom(rngState, "ci", (rng) => rng.nextChance(chance));
      return { caught: roll.value, rngState: roll.rngState };
    }
    case "never":
      return { caught: false, rngState };
    default:
      return assertNever(def.ciCatch);
  }
}

/** Returns initial stage, duration, and CI check count for a newly opened PR (skips CI during skip_tests challenge). */
export function initialPrStageFor(
  state: GameState,
  reviewer: PrReviewer,
): {
  readonly stage: PullRequest["stage"];
  readonly durationSec: Seconds;
  readonly ciChecksPassed: number;
} {
  if (state.events.activeChallenge?.kind === "skip_tests") {
    return {
      stage: "review",
      durationSec: reviewDurationFor(reviewer),
      ciChecksPassed: CORE_TUNING.pipeline.ciChecksCount,
    };
  }
  return {
    stage: "ci",
    durationSec: CORE_TUNING.pipeline.ciStageDurationSec,
    ciChecksPassed: 0,
  };
}

function noCatchResult(rngState: RngState): StageCheckResult {
  return { rngState, caughtBug: null, bounceBugType: null, caughtBy: null, isFlaky: false };
}

/** Evaluates build checks, practices, staging perf checks, CI coverage, and flaky bounces. */
export function evaluateCiStage(state: GameState, pr: PullRequest): StageCheckResult {
  if (state.events.activeChallenge?.kind === "skip_tests") {
    return noCatchResult(state.rng);
  }
  const ciEnabled = hasUpgradeEffect(state, "enable_ci");
  let rngState = state.rng;

  for (const bug of pr.bugs) {
    const check = rollCiBugCatch(state, rngState, bug, ciEnabled);
    rngState = check.rngState;
    if (check.caught) {
      return {
        rngState,
        caughtBug: bug,
        bounceBugType: bug.bugType,
        caughtBy: "ci",
        isFlaky: false,
      };
    }
  }

  if (ciEnabled && !hasUpgradeEffect(state, "ci_flaky_retry")) {
    const flaky = drawFrom(rngState, "ci", (rng) =>
      rng.nextChance(CORE_TUNING.pipeline.flakyTestChance),
    );
    rngState = flaky.rngState;
    if (flaky.value) {
      return {
        rngState,
        caughtBug: null,
        bounceBugType: null,
        caughtBy: "ci",
        isFlaky: true,
      };
    }
  }

  return noCatchResult(rngState);
}

/** Evaluates Priya's (or Review Bot's) PR review against remaining bugs using the review RNG stream. */
export function evaluateReviewStage(state: GameState, pr: PullRequest): StageCheckResult {
  if (
    pr.reviewer === "none" ||
    (pr.reviewer === "priya" && doesPriyaSkipBoilerplatePr(state, pr.ticketId))
  ) {
    return {
      rngState: state.rng,
      caughtBug: null,
      bounceBugType: null,
      caughtBy: null,
      isFlaky: false,
    };
  }
  const hasSeniorReviewer = pr.reviewer === "priya" || hasSeniorPerfReview(state);
  const catchRate =
    pr.reviewer === "bot"
      ? effectiveReviewBotCatchRate(state)
      : CORE_TUNING.pipeline.priyaCatchRate;
  let rngState = state.rng;

  for (const bug of pr.bugs) {
    const def: BugTypeDef = BUG_TYPES[bug.bugType];
    if (def.requiresSeniorReview && !hasSeniorReviewer) continue;
    const roll = drawFrom(rngState, "review", (rng) => rng.nextChance(catchRate));
    rngState = roll.rngState;
    if (roll.value) {
      return {
        rngState,
        caughtBug: bug,
        bounceBugType: bug.bugType,
        caughtBy: pr.reviewer,
        isFlaky: false,
      };
    }
  }

  return { rngState, caughtBug: null, bounceBugType: null, caughtBy: null, isFlaky: false };
}
