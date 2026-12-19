import {
  ENDLESS_OKRS,
  getEndlessOkr,
  getPostmortemDraftPerk,
  POSTMORTEM_DRAFT_PERKS,
} from "../content/v9/endless-okrs";
import type { EndlessOkrMutatorDef } from "../content/v9/endless-okrs";
import { TEACH_RULE_LIST } from "../content/v9/teach-rules";
import { effectiveDollarsPerSec } from "../formulas";
import { drawFrom } from "../rng";
import type { GameState } from "../state";
import type { QuarterlyOkrState } from "../state-v9";
import { allocateEntityId, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addDollars, addLessons, addXp, dollars, lessons, seconds, xp } from "../units";
import type { Seconds } from "../units";

export { switchSquad, syncSquadSlots } from "./endless-squads";

const MIN_OKR_REWARD_DOLLARS = 500;
const FALLBACK_OKR: EndlessOkrMutatorDef = ENDLESS_OKRS[0];

function okrShipTargetFor(def: EndlessOkrMutatorDef, quarterIndex: number): number {
  const baseTarget =
    def.metricKind === "min_tickets_shipped" || def.metricKind === "min_migrations"
      ? Math.max(1, Math.round(def.targetValue))
      : 8;
  return Math.round(baseTarget * (1 + Math.min(1, (quarterIndex - 1) * 0.15)));
}

function pickNextOkr(
  state: GameState,
  quarterIndex: number,
  streak: number,
  completedQuarters: number,
): { readonly okr: QuarterlyOkrState; readonly rngState: GameState["rng"] } {
  const draw = drawFrom(state.rng, "v9", (r) => r.nextInt(0, ENDLESS_OKRS.length - 1));
  const def = ENDLESS_OKRS[draw.value] ?? FALLBACK_OKR;
  return {
    rngState: draw.rngState,
    okr: {
      quarterIndex,
      okrId: def.id,
      title: def.title,
      mutatorId: def.id,
      remainingSec: def.durationSec,
      durationSec: def.durationSec,
      progress: 0,
      target: okrShipTargetFor(def, quarterIndex),
      streak,
      completedQuarters,
      failedIncidentsInQuarter: 0,
    },
  };
}

/** Starts the initial Endless Quarterly OKR if Endless mode is active and no quarter is running. */
export function ensureEndlessOkrStarted(state: GameState): StepResult {
  if (!state.ending?.endlessActive || state.v9.endless.okr !== null) {
    return { state, events: [] };
  }
  const picked = pickNextOkr(state, 1, 0, 0);
  const next: GameState = {
    ...state,
    rng: picked.rngState,
    v9: { ...state.v9, endless: { ...state.v9.endless, okr: picked.okr } },
  };
  return {
    state: next,
    events: [
      {
        type: "QuarterlyOkrStarted",
        quarterIndex: picked.okr.quarterIndex,
        okrId: picked.okr.okrId,
        mutatorId: picked.okr.mutatorId,
        target: picked.okr.target,
      },
    ],
  };
}

function computeQuarterPayout(
  state: GameState,
  def: EndlessOkrMutatorDef,
  succeeded: boolean,
  streak: number,
) {
  if (!succeeded) {
    return { rewardDollars: dollars(0), rewardXp: xp(0), rewardLessons: lessons(0) };
  }
  const streakMult = 1 + Math.min(1.5, streak * 0.25);
  return {
    rewardDollars: dollars(
      Math.max(
        MIN_OKR_REWARD_DOLLARS,
        Math.round(effectiveDollarsPerSec(state) * def.payoutIncomeSec * streakMult),
      ),
    ),
    rewardXp: xp(Math.round(def.payoutXp * streakMult)),
    rewardLessons: def.payoutLessons,
  };
}

function buildQuarterRolloverEvents(
  prev: QuarterlyOkrState,
  next: QuarterlyOkrState,
  succeeded: boolean,
  payout: ReturnType<typeof computeQuarterPayout>,
) {
  return [
    {
      type: "QuarterlyOkrCompleted" as const,
      quarterIndex: prev.quarterIndex,
      okrId: prev.okrId,
      succeeded,
      streak: next.streak,
      rewardDollars: payout.rewardDollars,
      rewardXp: payout.rewardXp,
    },
    {
      type: "QuarterlyOkrStarted" as const,
      quarterIndex: next.quarterIndex,
      okrId: next.okrId,
      mutatorId: next.mutatorId,
      target: next.target,
    },
  ];
}

function finalizeQuarter(state: GameState, okr: QuarterlyOkrState): StepResult {
  const def = getEndlessOkr(okr.okrId) ?? FALLBACK_OKR;
  const zeroSevViolated = def.metricKind === "max_incidents" && okr.failedIncidentsInQuarter > 0;
  const succeeded = okr.progress >= okr.target && !zeroSevViolated;
  const nextStreak = succeeded ? okr.streak + 1 : 0;
  const payout = computeQuarterPayout(state, def, succeeded, nextStreak);
  const picked = pickNextOkr(
    state,
    okr.quarterIndex + 1,
    nextStreak,
    okr.completedQuarters + (succeeded ? 1 : 0),
  );
  const next: GameState = {
    ...state,
    rng: picked.rngState,
    currencies: {
      ...state.currencies,
      dollars: addDollars(state.currencies.dollars, payout.rewardDollars),
      xp: addXp(state.currencies.xp, payout.rewardXp),
      lessons: addLessons(state.currencies.lessons, payout.rewardLessons),
    },
    stats: { ...state.stats, lifetimeXp: addXp(state.stats.lifetimeXp, payout.rewardXp) },
    v9: { ...state.v9, endless: { ...state.v9.endless, okr: picked.okr } },
  };
  return { state: next, events: buildQuarterRolloverEvents(okr, picked.okr, succeeded, payout) };
}

/** Advances the active Endless Quarterly OKR timer on Tick and rolls over completed quarters. */
export function tickEndlessOkr(state: GameState, dt: Seconds): StepResult {
  if (!state.ending?.endlessActive) return { state, events: [] };
  if (state.v9.endless.okr === null) return ensureEndlessOkrStarted(state);
  const okr = state.v9.endless.okr;
  const remainingSec = seconds(Math.max(0, okr.remainingSec - dt));
  if (remainingSec > 0) {
    return {
      state: {
        ...state,
        v9: { ...state.v9, endless: { ...state.v9.endless, okr: { ...okr, remainingSec } } },
      },
      events: [],
    };
  }
  return finalizeQuarter(state, { ...okr, remainingSec: seconds(0) });
}

/** Increments active Endless OKR progress when a ticket ships (and completes early if target met). */
export function recordEndlessOkrShip(state: GameState, escapedBugCount: number): StepResult {
  const okr = state.v9.endless.okr;
  if (!state.ending?.endlessActive || okr === null) return { state, events: [] };
  const def = getEndlessOkr(okr.okrId) ?? FALLBACK_OKR;
  if (def.metricKind === "max_incidents" && escapedBugCount > 0) return { state, events: [] };
  const nextProgress = okr.progress + 1;
  const updated: QuarterlyOkrState = { ...okr, progress: nextProgress };
  const nextState: GameState = {
    ...state,
    v9: { ...state.v9, endless: { ...state.v9.endless, okr: updated } },
  };
  if (nextProgress >= updated.target && def.metricKind !== "max_incidents") {
    return finalizeQuarter(nextState, updated);
  }
  return { state: nextState, events: [] };
}

/** Tracks an incident occurring during the active Endless OKR quarter. */
export function recordEndlessOkrIncident(state: GameState): GameState {
  const okr = state.v9.endless.okr;
  if (!state.ending?.endlessActive || okr === null) return state;
  return {
    ...state,
    v9: {
      ...state.v9,
      endless: {
        ...state.v9.endless,
        okr: { ...okr, failedIncidentsInQuarter: okr.failedIncidentsInQuarter + 1 },
      },
    },
  };
}

/** Offers a 1-of-3 Postmortem perk draft from `POSTMORTEM_DRAFT_PERKS` after an Endless incident. */
export function offerPostmortemDraft(state: GameState, incidentId: string): StepResult {
  if (!state.ending?.endlessActive || state.v9.endless.postmortemDraft !== null) {
    return { state, events: [] };
  }
  const counts = new Map<string, number>();
  for (const id of state.v9.endless.pickedPostmortemPerks) {
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const eligible = POSTMORTEM_DRAFT_PERKS.filter(
    (perk) => (counts.get(perk.id) ?? 0) < perk.maxStacks,
  );
  const pool = eligible.length >= 3 ? [...eligible] : [...POSTMORTEM_DRAFT_PERKS];

  let rngState = state.rng;
  const options: string[] = [];
  while (options.length < 3 && pool.length > 0) {
    const draw = drawFrom(rngState, "v9", (r) => r.nextInt(0, pool.length - 1));
    rngState = draw.rngState;
    const chosen = pool.splice(draw.value, 1)[0];
    if (chosen !== undefined) options.push(chosen.id);
  }
  const alloc = allocateEntityId({ ...state, rng: rngState }, "pmd");
  const draft = { id: alloc.id, incidentId, options, createdAtSec: alloc.state.clock.elapsedSec };
  return {
    state: {
      ...alloc.state,
      v9: { ...alloc.state.v9, endless: { ...alloc.state.v9.endless, postmortemDraft: draft } },
    },
    events: [{ type: "PostmortemDraftOffered", draftId: draft.id, options }],
  };
}

function applyPostmortemLintUnlock(state: GameState, perkId: string): GameState {
  const def = getPostmortemDraftPerk(perkId);
  if (def?.effectKind !== "unlock_random_lint") return state;
  const nextRule = TEACH_RULE_LIST.find(
    (rule) => !state.v9.teach.unlockedBugTypes.includes(rule.bugType),
  );
  if (nextRule === undefined) return state;
  return {
    ...state,
    v9: {
      ...state.v9,
      teach: {
        ...state.v9.teach,
        unlockedRuleIds: [...state.v9.teach.unlockedRuleIds, nextRule.id],
        unlockedBugTypes: [...state.v9.teach.unlockedBugTypes, nextRule.bugType],
      },
    },
  };
}

/** Selects one of the 3 offered Postmortem perks and applies its permanent Endless Org bonus. */
export function pickPostmortemPerk(state: GameState, perkId: string): StepResult {
  const draft = state.v9.endless.postmortemDraft;
  if (draft === null) return reject(state, "PickPostmortemPerk", "not_found");
  if (!draft.options.includes(perkId)) return reject(state, "PickPostmortemPerk", "invalid_state");

  const nextPerks = [...state.v9.endless.pickedPostmortemPerks, perkId];
  const baseNext: GameState = {
    ...state,
    v9: {
      ...state.v9,
      endless: { ...state.v9.endless, postmortemDraft: null, pickedPostmortemPerks: nextPerks },
    },
  };
  return {
    state: applyPostmortemLintUnlock(baseNext, perkId),
    events: [{ type: "PostmortemPerkPicked", perkId }],
  };
}
