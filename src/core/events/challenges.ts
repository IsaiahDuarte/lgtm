import { CORE_TUNING } from "../content/events";
import type { ActiveChallengeState, ChallengeKind } from "../domain-types";
import type { DomainEvent } from "../events";
import { effectiveDollarsPerSec } from "../formulas";
import type { SquawkDmDecisionKind } from "../squawk-types";
import { triggerSquawk } from "../squawk/squawk";
import { isTutorialIntroCompleted } from "../progression/tutorial";
import type { GameState } from "../state";
import { allocateEntityId, mergeResult } from "../step-result";
import type { StepResult } from "../step-result";
import { addDollars, addXp, dollars, ratio, seconds } from "../units";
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

function buildChallengeSpec(
  id: string,
  state: GameState,
  kind: ChallengeKind,
): ActiveChallengeState {
  const cfg = CORE_TUNING.challenges;
  if (kind === "eod_demo") {
    return {
      id,
      kind,
      title: "CEO Demo Sprint",
      description: "Ship 1 PR before timer runs out!",
      remainingSec: cfg.eodDemoDurationSec,
      durationSec: cfg.eodDemoDurationSec,
      progress: 0,
      target: cfg.eodDemoTargetPrs,
      rewardDollars: computeChallengeDollars(
        state,
        cfg.eodDemoBonusIncomeSec,
        cfg.eodDemoMinDollars,
      ),
      rewardXp: cfg.eodDemoRewardXp,
    };
  }
  if (kind === "review_sprint") return buildReviewSprintSpec(id, state);
  return buildSkipTestsSpec(id, state);
}

function dmKindToChallengeKind(kind: SquawkDmDecisionKind): ChallengeKind | null {
  if (kind === "eod_demo") return "eod_demo";
  if (kind === "review_request") return "review_sprint";
  if (kind === "skip_tests") return "skip_tests";
  return null;
}

/** Returns true when natural DM challenge offers are eligible (never during first-PR onboarding). */
export function canSpawnNaturalChallenge(state: GameState): boolean {
  return (
    isTutorialIntroCompleted(state) &&
    state.events.activeChallenge === null &&
    state.squawk.pendingDmDecision === null
  );
}

/** Starts a timed mini-challenge when accepting a coworker DM decision (adds debt on skip_tests). */
export function startChallengeForDm(state: GameState, dmKind: SquawkDmDecisionKind): StepResult {
  const challengeKind = dmKindToChallengeKind(dmKind);
  if (challengeKind === null) return { state, events: [] };
  const alloc = allocateEntityId(state, "chal");
  const challenge = buildChallengeSpec(alloc.id, alloc.state, challengeKind);
  const nextProd =
    challengeKind === "skip_tests"
      ? {
          ...alloc.state.prod,
          coverageDebt: ratio(
            alloc.state.prod.coverageDebt + CORE_TUNING.squawk.skipTestsCoverageDebt,
          ),
        }
      : alloc.state.prod;
  const next: GameState = {
    ...alloc.state,
    prod: nextProd,
    events: { ...alloc.state.events, activeChallenge: challenge },
  };
  const event: DomainEvent = {
    type: "ChallengeStarted",
    challengeId: challenge.id,
    kind: challenge.kind,
    title: challenge.title,
    durationSec: challenge.durationSec,
    target: challenge.target,
    rewardDollars: challenge.rewardDollars,
    rewardXp: challenge.rewardXp,
  };
  return { state: next, events: [event] };
}

function completeChallenge(state: GameState, challenge: ActiveChallengeState): StepResult {
  const rewarded: GameState = {
    ...state,
    currencies: {
      ...state.currencies,
      dollars: addDollars(state.currencies.dollars, challenge.rewardDollars),
      xp: addXp(state.currencies.xp, challenge.rewardXp),
    },
    events: { ...state.events, activeChallenge: null },
  };
  const event: DomainEvent = {
    type: "ChallengeCompleted",
    challengeId: challenge.id,
    kind: challenge.kind,
    title: challenge.title,
    rewardDollars: challenge.rewardDollars,
    rewardXp: challenge.rewardXp,
  };
  return mergeResult(
    [event],
    triggerSquawk(
      rewarded,
      { kind: "challenge_completed", challengeKind: challenge.kind },
      {
        title: challenge.title,
        rewardDollars: challenge.rewardDollars,
        rewardXp: challenge.rewardXp,
      },
    ),
  );
}

/** Advances an active PR-shipping challenge (eod_demo or skip_tests) when a PR ships to prod. */
export function advanceChallengeOnPrShipped(state: GameState): StepResult {
  const active = state.events.activeChallenge;
  if (active === null || (active.kind !== "eod_demo" && active.kind !== "skip_tests")) {
    return { state, events: [] };
  }
  const nextProgress = active.progress + 1;
  if (nextProgress >= active.target) {
    return completeChallenge(state, active);
  }
  return {
    state: {
      ...state,
      events: { ...state.events, activeChallenge: { ...active, progress: nextProgress } },
    },
    events: [],
  };
}

/** Advances Priya's Audit (review_sprint) on clean hunk reviews or completes immediately on BugCaught. */
export function advanceChallengeOnReview(
  state: GameState,
  caughtBug: boolean,
  reviewedCleanly: boolean,
): StepResult {
  const active = state.events.activeChallenge;
  if (active?.kind !== "review_sprint") return { state, events: [] };
  if (!caughtBug && !reviewedCleanly) return { state, events: [] };
  const nextProgress = caughtBug ? active.target : active.progress + 1;
  if (nextProgress >= active.target) {
    return completeChallenge(state, active);
  }
  return {
    state: {
      ...state,
      events: { ...state.events, activeChallenge: { ...active, progress: nextProgress } },
    },
    events: [],
  };
}

/** Counts down the active DM challenge timer during Tick and emits ChallengeFailed on expiry. */
export function tickChallenge(state: GameState, dt: Seconds): StepResult {
  const active = state.events.activeChallenge;
  if (active === null) return { state, events: [] };
  const remaining = seconds(Math.max(0, active.remainingSec - dt));
  if (remaining > 0) {
    return {
      state: {
        ...state,
        events: { ...state.events, activeChallenge: { ...active, remainingSec: remaining } },
      },
      events: [],
    };
  }
  const cleared: GameState = { ...state, events: { ...state.events, activeChallenge: null } };
  const event: DomainEvent = {
    type: "ChallengeFailed",
    challengeId: active.id,
    kind: active.kind,
    title: active.title,
  };
  return mergeResult(
    [event],
    triggerSquawk(
      cleared,
      { kind: "challenge_failed", challengeKind: active.kind },
      { title: active.title },
    ),
  );
}
