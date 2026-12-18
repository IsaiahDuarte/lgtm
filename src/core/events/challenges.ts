import { CORE_TUNING } from "../content/events";
import type { ActiveChallengeState } from "../domain-types";
import type { DomainEvent } from "../events";
import { isTutorialIntroCompleted } from "../progression/tutorial";
import type { SquawkDmDecisionKind } from "../squawk-types";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { allocateEntityId, mergeResult } from "../step-result";
import type { StepResult } from "../step-result";
import { addDollars, addXp, ratio, seconds } from "../units";
import type { Seconds } from "../units";
import { buildChallengeSpec, dmKindToChallengeKind } from "./challenge-specs";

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
    stats: {
      ...state.stats,
      lifetimeXp: addXp(state.stats.lifetimeXp, challenge.rewardXp),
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

function incrementChallengeProgress(
  state: GameState,
  active: ActiveChallengeState,
  nextProgress: number,
): StepResult {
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

/** Advances an active PR-shipping challenge (eod_demo, skip_tests, or clean_ship on 0 bugs) on ship. */
export function advanceChallengeOnPrShipped(state: GameState, escapedBugCount = 0): StepResult {
  const active = state.events.activeChallenge;
  if (active === null) return { state, events: [] };
  if (active.kind === "clean_ship") {
    if (escapedBugCount > 0) return { state, events: [] };
    return incrementChallengeProgress(state, active, active.progress + 1);
  }
  if (active.kind !== "eod_demo" && active.kind !== "skip_tests") {
    return { state, events: [] };
  }
  return incrementChallengeProgress(state, active, active.progress + 1);
}

/** Advances Token Burn Sprint (prompt_sprint) whenever a prompt streams a new hunk. */
export function advanceChallengeOnPrompt(state: GameState): StepResult {
  const active = state.events.activeChallenge;
  if (active?.kind !== "prompt_sprint") return { state, events: [] };
  return incrementChallengeProgress(state, active, active.progress + 1);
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
  return incrementChallengeProgress(state, active, nextProgress);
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
