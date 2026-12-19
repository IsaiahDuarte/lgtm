import { BRAND } from "../content/brand";
import { V6_TUNING } from "../content/v6/tuning-v6";
import { WANDER_BROKE_FEATURES, WANDER_FEATURES } from "../content/v6/v6-copy";
import type { BugType } from "../domain-types";
import { syncDerivedEconomy } from "../economy/income";
import type { DomainEvent } from "../events";
import { activeModelDef, effectiveDollarsPerSec } from "../formulas";
import { stickerBonus } from "../formulas-v6";
import { drawFrom } from "../rng";
import type { GameState } from "../state";
import type { StepResult } from "../step-result";
import { addDollars, addUsers, dollars, ratio, seconds, users } from "../units";
import type { Seconds } from "../units";

function ownsTestNecromancerPractice(state: GameState): boolean {
  return (
    (state.upgrades.practices["coverage_gate"] ?? 0) > 0 ||
    (state.upgrades.practices["tdd_workflow"] ?? 0) > 0 ||
    (state.upgrades.tools["unit_tests"] ?? 0) > 0
  );
}

/**
 * Test Necromancer synergy (V7 §1.2, §5.3): when YOLO stance triggers deleted_tests and the
 * player owns Coverage Gate / test practices, catching or blocking it pays a juicy cash bounty.
 */
export function maybePayTestNecromancer(
  state: GameState,
  prId: string,
  bugType: BugType | null,
): StepResult {
  if (bugType !== "deleted_tests") return { state, events: [] };
  if (state.v6.stance !== "yolo") return { state, events: [] };
  if (!ownsTestNecromancerPractice(state)) return { state, events: [] };

  const cfg = V6_TUNING.quirks;
  const base = Math.max(
    cfg.necromancerMinDollars,
    Math.round(effectiveDollarsPerSec(state) * cfg.necromancerIncomeSec),
  );
  const bonusDollars = dollars(Math.round(base * (1 + stickerBonus(state, "necromancerPct"))));
  const count = state.v6.quirks.necromancerCount + 1;
  return {
    state: {
      ...state,
      currencies: {
        ...state.currencies,
        dollars: addDollars(state.currencies.dollars, bonusDollars),
      },
      v6: {
        ...state.v6,
        quirks: { ...state.v6.quirks, necromancerCount: count },
      },
    },
    events: [{ type: "TestNecromancerBounty", prId, bonusDollars, count }],
  };
}

function applyAgentWanderViral(state: GameState): StepResult {
  const featDraw = drawFrom(state.rng, "v6", (rng) => rng.nextInt(0, WANDER_FEATURES.length - 1));
  const featureName =
    WANDER_FEATURES[featDraw.value] ?? WANDER_FEATURES[0] ?? "Unrequested feature";
  const cfg = V6_TUNING.quirks;
  const usersGained = users(
    Math.max(cfg.wanderViralMinUsers, Math.round(state.product.users * cfg.wanderViralUserPct)),
  );
  const nextState = syncDerivedEconomy({
    ...state,
    rng: featDraw.rngState,
    product: { ...state.product, users: addUsers(state.product.users, usersGained) },
    v6: {
      ...state.v6,
      quirks: { ...state.v6.quirks, lastWanderAtSec: state.clock.elapsedSec },
    },
  });
  const caption = `${BRAND} shipped "${featureName}" without asking (+${String(usersGained)} users)`;
  return {
    state: nextState,
    events: [{ type: "AgentWandered", outcome: "viral", featureName, usersGained, caption }],
  };
}

function applyAgentWanderBroke(state: GameState): StepResult {
  const draw = drawFrom(state.rng, "v6", (rng) => rng.nextInt(0, WANDER_BROKE_FEATURES.length - 1));
  const featureName = WANDER_BROKE_FEATURES[draw.value] ?? WANDER_BROKE_FEATURES[0] ?? "refactored";
  const nextState: GameState = {
    ...state,
    rng: draw.rngState,
    prod: {
      ...state.prod,
      coverageDebt: ratio(Math.min(1, state.prod.coverageDebt + 0.02)),
    },
    v6: {
      ...state.v6,
      quirks: { ...state.v6.quirks, lastWanderAtSec: state.clock.elapsedSec },
    },
  };
  const caption = `${BRAND} wandered off and ${featureName}. Something feels slightly off.`;
  return {
    state: nextState,
    events: [
      { type: "AgentWandered", outcome: "broke", featureName, usersGained: users(0), caption },
    ],
  };
}

/**
 * Agent Wander synergy: Quill Agent occasionally wanders to ship an unrequested viral feature
 * (+users) or slips a minor quirk (`broke`), gated by a 90s cooldown on the isolated `"v6"` stream.
 */
export function maybeTriggerAgentWander(state: GameState): StepResult {
  if (activeModelDef(state).quirk !== "wanders") return { state, events: [] };
  const lastAt = state.v6.quirks.lastWanderAtSec;
  if (lastAt !== null && state.clock.elapsedSec - lastAt < V6_TUNING.quirks.wanderCooldownSec) {
    return { state, events: [] };
  }
  const triggerRoll = drawFrom(state.rng, "v6", (rng) =>
    rng.nextChance(V6_TUNING.quirks.wanderChancePerHunk),
  );
  const withRng: GameState = { ...state, rng: triggerRoll.rngState };
  if (!triggerRoll.value) return { state: withRng, events: [] };

  const viralRoll = drawFrom(withRng.rng, "v6", (rng) =>
    rng.nextChance(V6_TUNING.quirks.wanderViralChance),
  );
  const afterRoll: GameState = { ...withRng, rng: viralRoll.rngState };
  return viralRoll.value ? applyAgentWanderViral(afterRoll) : applyAgentWanderBroke(afterRoll);
}

/** Primes a guaranteed 10x Engineer crit once per Reasoning stall when tapping the thinking bubble. */
export function primeCritFromThinkingBubble(state: GameState): StepResult {
  if (state.v6.quirks.bubbleTappedForStall) {
    return { state, events: [] };
  }
  const alreadyPrimed = state.v6.quirks.critPrimed;
  const nextState: GameState = {
    ...state,
    v6: {
      ...state.v6,
      quirks: {
        ...state.v6.quirks,
        critPrimed: true,
        bubbleTappedForStall: true,
        bubblesTapped: state.v6.quirks.bubblesTapped + 1,
      },
    },
  };
  const events: DomainEvent[] = alreadyPrimed
    ? []
    : [{ type: "CritPrimed", source: "thinking_bubble" }];
  return { state: nextState, events };
}

function activateMergeLord(state: GameState, progressEvent: DomainEvent): StepResult {
  const cfg = V6_TUNING.quirks;
  const durationSec = seconds(cfg.mergeLordDurationSec + stickerBonus(state, "mergeLordSec"));
  return {
    state: {
      ...state,
      v6: {
        ...state.v6,
        quirks: { ...state.v6.quirks, mergeLordChain: 0, mergeLordRemainingSec: durationSec },
      },
    },
    events: [
      progressEvent,
      { type: "MergeLordActivated", multiplier: cfg.mergeLordCashMult, durationSec },
    ],
  };
}

/** Tracks consecutive Swarm merge conflict resolutions and triggers 45s Merge Lord (x2 cash & speed). */
export function recordMergeConflictOutcome(state: GameState, resolved: boolean): StepResult {
  if (!resolved) {
    if (state.v6.quirks.mergeLordChain === 0) return { state, events: [] };
    return {
      state: { ...state, v6: { ...state.v6, quirks: { ...state.v6.quirks, mergeLordChain: 0 } } },
      events: [],
    };
  }
  const cfg = V6_TUNING.quirks;
  const nextChain = state.v6.quirks.mergeLordChain + 1;
  const progressEvent: DomainEvent = {
    type: "MergeLordProgress",
    chain: nextChain,
    target: cfg.mergeLordTargetChain,
  };
  if (nextChain >= cfg.mergeLordTargetChain) {
    return activateMergeLord(state, progressEvent);
  }
  return {
    state: {
      ...state,
      v6: { ...state.v6, quirks: { ...state.v6.quirks, mergeLordChain: nextChain } },
    },
    events: [progressEvent],
  };
}

/** Counts down the active Merge Lord buff duration and emits MergeLordEnded on expiry. */
export function tickMergeLord(state: GameState, dt: Seconds): StepResult {
  const remaining = state.v6.quirks.mergeLordRemainingSec;
  if (remaining <= 0) return { state, events: [] };
  const nextSec = seconds(Math.max(0, remaining - dt));
  const nextState: GameState = {
    ...state,
    v6: {
      ...state.v6,
      quirks: { ...state.v6.quirks, mergeLordRemainingSec: nextSec },
    },
  };
  return nextSec <= 0
    ? { state: nextState, events: [{ type: "MergeLordEnded" }] }
    : { state: nextState, events: [] };
}
