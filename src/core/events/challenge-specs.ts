import { assertNever } from "../assert";
import { CORE_TUNING } from "../content/events";
import type { ActiveChallengeState, ChallengeKind } from "../domain-types";
import { effectiveDollarsPerSec } from "../formulas";
import type { SquawkDmDecisionKind } from "../squawk-types";
import type { GameState } from "../state";
import { dollars } from "../units";
import type { Dollars, Seconds } from "../units";

function computeChallengeDollars(
  state: GameState,
  incomeSec: Seconds,
  minDollars: Dollars,
  multiplier = 1,
): Dollars {
  const scaled = Math.round(effectiveDollarsPerSec(state) * incomeSec * multiplier);
  return dollars(Math.max(minDollars, scaled));
}

function buildEodDemoSpec(id: string, state: GameState): ActiveChallengeState {
  const cfg = CORE_TUNING.challenges;
  return {
    id,
    kind: "eod_demo",
    title: "CEO Demo Sprint",
    description: "Ship 1 PR before timer runs out!",
    remainingSec: cfg.eodDemoDurationSec,
    durationSec: cfg.eodDemoDurationSec,
    progress: 0,
    target: cfg.eodDemoTargetPrs,
    rewardDollars: computeChallengeDollars(state, cfg.eodDemoBonusIncomeSec, cfg.eodDemoMinDollars),
    rewardXp: cfg.eodDemoRewardXp,
  };
}

function buildReviewSprintSpec(id: string, state: GameState): ActiveChallengeState {
  const cfg = CORE_TUNING.challenges;
  return {
    id,
    kind: "review_sprint",
    title: "Priya's Audit",
    description: "Review 2 hunks cleanly or catch 1 bug!",
    remainingSec: cfg.reviewSprintDurationSec,
    durationSec: cfg.reviewSprintDurationSec,
    progress: 0,
    target: cfg.reviewSprintTargetHunks,
    rewardDollars: computeChallengeDollars(
      state,
      cfg.reviewSprintBonusIncomeSec,
      cfg.reviewSprintMinDollars,
    ),
    rewardXp: cfg.reviewSprintRewardXp,
  };
}

function buildSkipTestsSpec(id: string, state: GameState): ActiveChallengeState {
  const cfg = CORE_TUNING.challenges;
  return {
    id,
    kind: "skip_tests",
    title: "Skip CI Gamble",
    description: "Ship next PR skipping CI in 45s for 2x cash, +5% coverage debt",
    remainingSec: cfg.skipTestsDurationSec,
    durationSec: cfg.skipTestsDurationSec,
    progress: 0,
    target: cfg.skipTestsTargetPrs,
    rewardDollars: computeChallengeDollars(
      state,
      cfg.skipTestsBonusIncomeSec,
      cfg.skipTestsMinDollars,
      cfg.skipTestsCashMultiplier,
    ),
    rewardXp: cfg.skipTestsRewardXp,
  };
}

function buildCleanShipSpec(id: string, state: GameState): ActiveChallengeState {
  const cfg = CORE_TUNING.challenges;
  return {
    id,
    kind: "clean_ship",
    title: "Clean Ship Sprint",
    description: "Ship 1 clean PR with 0 bugs in 75s!",
    remainingSec: cfg.cleanShipDurationSec,
    durationSec: cfg.cleanShipDurationSec,
    progress: 0,
    target: cfg.cleanShipTargetPrs,
    rewardDollars: computeChallengeDollars(
      state,
      cfg.cleanShipBonusIncomeSec,
      cfg.cleanShipMinDollars,
    ),
    rewardXp: cfg.cleanShipRewardXp,
  };
}

function buildPromptSprintSpec(id: string, state: GameState): ActiveChallengeState {
  const cfg = CORE_TUNING.challenges;
  return {
    id,
    kind: "prompt_sprint",
    title: "Token Burn Sprint",
    description: "Fire 4 prompts in 45s to pad the AI-adoption dashboard!",
    remainingSec: cfg.promptSprintDurationSec,
    durationSec: cfg.promptSprintDurationSec,
    progress: 0,
    target: cfg.promptSprintTargetPrompts,
    rewardDollars: computeChallengeDollars(
      state,
      cfg.promptSprintBonusIncomeSec,
      cfg.promptSprintMinDollars,
    ),
    rewardXp: cfg.promptSprintRewardXp,
  };
}

/** Constructs an ActiveChallengeState with income-scaled rewards for a ChallengeKind. */
export function buildChallengeSpec(
  id: string,
  state: GameState,
  kind: ChallengeKind,
): ActiveChallengeState {
  switch (kind) {
    case "eod_demo":
      return buildEodDemoSpec(id, state);
    case "review_sprint":
      return buildReviewSprintSpec(id, state);
    case "skip_tests":
      return buildSkipTestsSpec(id, state);
    case "clean_ship":
      return buildCleanShipSpec(id, state);
    case "prompt_sprint":
      return buildPromptSprintSpec(id, state);
    default:
      return assertNever(kind);
  }
}

/** Maps a coworker DM decision kind to its corresponding timed mini-challenge, if any. */
export function dmKindToChallengeKind(kind: SquawkDmDecisionKind): ChallengeKind | null {
  switch (kind) {
    case "eod_demo":
      return "eod_demo";
    case "review_request":
      return "review_sprint";
    case "skip_tests":
      return "skip_tests";
    case "clean_ship":
      return "clean_ship";
    case "prompt_sprint":
      return "prompt_sprint";
    case "job_offer":
      return null;
    default:
      return assertNever(kind);
  }
}
