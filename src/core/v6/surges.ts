import { FRONT_PAGE_ROASTS } from "../content/v6/surges";
import { V6_TUNING } from "../content/v6/tuning-v6";
import { effectiveComboMultiplier, effectiveDollarsPerSec } from "../formulas";
import { drawFrom } from "../rng";
import type { GameState } from "../state";
import type { ActiveSurge, SurgeChoice } from "../state-v6";
import { allocateEntityId, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addDollars, addSeconds, addUsers, dollars, seconds, users } from "../units";
import type { Seconds } from "../units";
import { applyInfluencerResolution } from "./surge-influencer";

function isSurgeBlocked(state: GameState): boolean {
  return (
    state.v6.surge.active !== null ||
    state.v6.rewrite !== null ||
    state.v6.autopilot.phase === "running" ||
    state.boss !== null ||
    state.mergeConflict !== null ||
    state.jobHopOffer !== null ||
    state.ending !== null ||
    state.events.activeEvent?.kind === "incident"
  );
}

function isSurgePaused(state: GameState): boolean {
  return (
    state.v6.rewrite !== null ||
    state.boss !== null ||
    state.mergeConflict !== null ||
    state.events.activeEvent?.kind === "incident"
  );
}

function buildActiveSurge(
  id: string,
  kind: "front_page" | "influencer_bug",
  durationSec: Seconds,
  roastSeq: number,
): ActiveSurge {
  return {
    id,
    kind,
    remainingSec: durationSec,
    durationSec,
    autoscaleLevel: 0,
    lastAutoscaleAtSec: null,
    choice: null,
    roastSeq,
    roastClockSec: seconds(0),
    usersGained: users(0),
    dollarsGained: dollars(0),
  };
}

function startWindowSurge(
  state: GameState,
  kind: "front_page" | "influencer_bug",
  durationSec: Seconds,
): StepResult {
  const alloc = allocateEntityId(state, "surge");
  const roastDraw = drawFrom(alloc.state.rng, "v6", (r) =>
    r.nextInt(0, Math.max(0, FRONT_PAGE_ROASTS.length - 1)),
  );
  const active = buildActiveSurge(alloc.id, kind, durationSec, roastDraw.value);
  const nextEligibleAtSec = addSeconds(
    alloc.state.clock.elapsedSec,
    V6_TUNING.surges.globalCooldownSec,
  );
  return {
    state: {
      ...alloc.state,
      rng: roastDraw.rngState,
      v6: {
        ...alloc.state.v6,
        surge: { active, nextEligibleAtSec, count: alloc.state.v6.surge.count + 1 },
        stats: { ...alloc.state.v6.stats, surges: alloc.state.v6.stats.surges + 1 },
      },
    },
    events: [{ type: "SurgeStarted", surgeId: alloc.id, kind, durationSec }],
  };
}

function triggerProductHuntJackpot(state: GameState): StepResult {
  const alloc = allocateEntityId(state, "surge");
  const cfg = V6_TUNING.surges;
  const cash = dollars(
    Math.max(
      cfg.productHuntMinDollars,
      Math.round(effectiveDollarsPerSec(alloc.state) * cfg.productHuntIncomeSec),
    ),
  );
  const nextEligibleAtSec = addSeconds(alloc.state.clock.elapsedSec, cfg.globalCooldownSec);
  return {
    state: {
      ...alloc.state,
      currencies: {
        ...alloc.state.currencies,
        dollars: addDollars(alloc.state.currencies.dollars, cash),
      },
      v6: {
        ...alloc.state.v6,
        surge: {
          active: null,
          nextEligibleAtSec,
          count: alloc.state.v6.surge.count + 1,
        },
        stats: { ...alloc.state.v6.stats, surges: alloc.state.v6.stats.surges + 1 },
      },
    },
    events: [
      { type: "SurgeStarted", surgeId: alloc.id, kind: "product_hunt", durationSec: seconds(0) },
      {
        type: "SurgeEnded",
        surgeId: alloc.id,
        kind: "product_hunt",
        usersGained: users(0),
        dollarsGained: cash,
      },
    ],
  };
}

/** Deterministically rolls for Front Page, Product Hunt #1, or Influencer Bug on ticket ship. */
export function maybeTriggerSurgeOnShip(state: GameState, escapedBugCount: number): StepResult {
  const cfg = V6_TUNING.surges;
  if (isSurgeBlocked(state) || state.clock.elapsedSec < state.v6.surge.nextEligibleAtSec) {
    return { state, events: [] };
  }
  if (escapedBugCount > 0) {
    if (state.clock.act < 2) return { state, events: [] };
    const roll = drawFrom(state.rng, "v6", (r) => r.nextChance(cfg.influencerChance));
    const withRng: GameState = { ...state, rng: roll.rngState };
    return roll.value
      ? startWindowSurge(withRng, "influencer_bug", cfg.influencerDurationSec)
      : { state: withRng, events: [] };
  }
  if (state.clock.act < cfg.frontPageAct) return { state, events: [] };

  let current = state;
  if (effectiveComboMultiplier(current) >= cfg.productHuntMinComboMult) {
    const phRoll = drawFrom(current.rng, "v6", (r) => r.nextChance(cfg.productHuntChance));
    current = { ...current, rng: phRoll.rngState };
    if (phRoll.value) return triggerProductHuntJackpot(current);
  }
  const fpRoll = drawFrom(current.rng, "v6", (r) => r.nextChance(cfg.frontPageChance));
  current = { ...current, rng: fpRoll.rngState };
  return fpRoll.value
    ? startWindowSurge(current, "front_page", cfg.frontPageDurationSec)
    : { state: current, events: [] };
}

function nextAutoscaleLevel(level: 0 | 1 | 2 | 3): 1 | 2 | 3 | null {
  if (level === 0) return 1;
  if (level === 1) return 2;
  if (level === 2) return 3;
  return null;
}

/** Raises Front Page autoscale level (up to 3) to capture more of the x10 user surge. */
export function autoscaleSurge(state: GameState): StepResult {
  const active = state.v6.surge.active;
  if (active?.kind !== "front_page") return reject(state, "AutoscaleSurge", "v6_invalid_target");
  if (isSurgePaused(state)) return reject(state, "AutoscaleSurge", "v6_busy");
  const nextLevel = nextAutoscaleLevel(active.autoscaleLevel);
  if (nextLevel === null) return reject(state, "AutoscaleSurge", "v6_invalid_target");
  if (
    active.lastAutoscaleAtSec !== null &&
    state.clock.elapsedSec - active.lastAutoscaleAtSec <
      V6_TUNING.surges.frontPageAutoscaleCooldownSec
  ) {
    return reject(state, "AutoscaleSurge", "v6_busy");
  }
  const updated: ActiveSurge = {
    ...active,
    autoscaleLevel: nextLevel,
    lastAutoscaleAtSec: state.clock.elapsedSec,
  };
  return {
    state: { ...state, v6: { ...state.v6, surge: { ...state.v6.surge, active: updated } } },
    events: [{ type: "SurgeAutoscaled", surgeId: active.id, level: nextLevel }],
  };
}

/** Resolves an active Influencer Bug surge via `"lean_in"` or `"patch"`. */
export function resolveInfluencerBug(state: GameState, choice: SurgeChoice): StepResult {
  const active = state.v6.surge.active;
  if (active?.kind !== "influencer_bug" || active.choice !== null) {
    return reject(state, "ResolveInfluencerBug", "v6_invalid_target");
  }
  return applyInfluencerResolution(state, active, choice, false);
}

/** Records user inflow gained while a Front Page surge is running. */
export function recordFrontPageUsers(state: GameState, gained: number): GameState {
  const active = state.v6.surge.active;
  if (active?.kind !== "front_page" || gained <= 0) return state;
  return {
    ...state,
    v6: {
      ...state.v6,
      surge: {
        ...state.v6.surge,
        active: { ...active, usersGained: addUsers(active.usersGained, users(gained)) },
      },
    },
  };
}

/** Advances an active Viral Surge timer and rotates Front Page roasts every 4s. */
export function tickSurge(state: GameState, dt: Seconds): StepResult {
  const active = state.v6.surge.active;
  if (active === null || isSurgePaused(state)) return { state, events: [] };

  const remainingSec = seconds(Math.max(0, active.remainingSec - dt));
  if (remainingSec <= 0) {
    if (active.kind === "influencer_bug") {
      return applyInfluencerResolution(state, active, "patch", true);
    }
    return {
      state: { ...state, v6: { ...state.v6, surge: { ...state.v6.surge, active: null } } },
      events: [
        {
          type: "SurgeEnded",
          surgeId: active.id,
          kind: "front_page",
          usersGained: active.usersGained,
          dollarsGained: active.dollarsGained,
        },
      ],
    };
  }
  const interval = V6_TUNING.surges.frontPageRoastIntervalSec;
  const nextRoastClock = active.roastClockSec + dt;
  const steps = Math.floor(nextRoastClock / interval);
  const updated: ActiveSurge = {
    ...active,
    remainingSec,
    roastSeq: active.roastSeq + steps,
    roastClockSec: seconds(nextRoastClock - steps * interval),
  };
  return {
    state: { ...state, v6: { ...state.v6, surge: { ...state.v6.surge, active: updated } } },
    events: [],
  };
}
