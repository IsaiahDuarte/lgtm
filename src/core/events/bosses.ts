import { ACT_BOSSES, getActBoss, getGameEnding } from "../content/act23/bosses-endings";
import type { BossEventDef } from "../content/act23/schemas-act23";
import { ACT23_TUNING } from "../content/act23/tuning-act23";
import type {
  ActiveBossState,
  EndingState,
  FinaleEndingChoice,
  GameEndingId,
} from "../domain-types";
import type { DomainEvent } from "../events";
import { effectiveDollarsPerSec } from "../formulas";
import { computeBossTarget } from "../formulas-v1";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addDollars, addLessons, addXp, dollars, lessons, seconds, xp } from "../units";
import type { Seconds } from "../units";
import { THE_PR_BOSS_ID, isBossStartable, isBossTicketReached } from "./boss-availability";

export { computeBossTarget } from "../formulas-v1";

function buildActiveBoss(state: GameState, boss: BossEventDef, target: number): ActiveBossState {
  return {
    bossId: boss.id,
    act: boss.act,
    minigameKind: boss.minigameKind,
    startedAtSec: state.clock.elapsedSec,
    remainingSec: boss.durationSec,
    durationSec: boss.durationSec,
    stage: 1,
    totalStages: boss.stages,
    progress: 0,
    target,
    awaitFinaleChoice: boss.id === THE_PR_BOSS_ID,
  };
}

/** Starts a specific Act boss encounter cleanly and fires its Squawk warning beat. */
export function startBoss(state: GameState, boss: BossEventDef): StepResult {
  const target = computeBossTarget(state, boss);
  const activeBoss = buildActiveBoss(state, boss, target);
  const firedBeatIds = state.story.firedBeatIds.includes(boss.storyBeatId)
    ? state.story.firedBeatIds
    : [...state.story.firedBeatIds, boss.storyBeatId];
  const next: GameState = {
    ...state,
    boss: activeBoss,
    story: { ...state.story, firedBeatIds },
    stats: {
      ...state.stats,
      thePrOpened: state.stats.thePrOpened || boss.id === THE_PR_BOSS_ID,
    },
  };
  const event: DomainEvent = {
    type: "BossStarted",
    bossId: boss.id,
    target,
    durationSec: boss.durationSec,
  };
  return mergeResult([event], triggerSquawk(next, { kind: "boss_start", bossId: boss.id }));
}

function hasBlockingMinigame(state: GameState): boolean {
  return (
    state.boss !== null ||
    state.events.activeEvent !== null ||
    state.events.pendingWarning !== null ||
    state.mergeConflict !== null
  );
}

function maybeAnnounceAct1Boss(state: GameState): StepResult {
  const ready = ACT_BOSSES.find(
    (boss) =>
      boss.act === 1 &&
      !state.defeatedBossIds.includes(boss.id) &&
      !state.story.firedBeatIds.includes(boss.storyBeatId) &&
      isBossTicketReached(state, boss),
  );
  if (ready === undefined) return { state, events: [] };
  const marked: GameState = {
    ...state,
    story: { ...state.story, firedBeatIds: [...state.story.firedBeatIds, ready.storyBeatId] },
  };
  return triggerSquawk(marked, { kind: "boss_start", bossId: ready.id });
}

/**
 * Triggers any eligible undefeated Act 2-3 boss matching the active or shipped trigger ticket.
 * Act 1 bosses announce Marcus's @here Squawk warning and start on explicit StartBoss so Phase 2
 * Act 1 balance pacing stays 100% intact while remaining discoverable and playable.
 */
export function maybeStartActBoss(state: GameState): StepResult {
  if (state.clock.act === 1) {
    return maybeAnnounceAct1Boss(state);
  }
  if (hasBlockingMinigame(state) || state.bossRetryCooldownSec > 0) {
    return { state, events: [] };
  }
  const candidate = ACT_BOSSES.find(
    (boss) =>
      boss.act === state.clock.act &&
      !state.defeatedBossIds.includes(boss.id) &&
      isBossTicketReached(state, boss),
  );
  if (candidate === undefined) return { state, events: [] };
  return startBoss(state, candidate);
}

/**
 * Explicitly starts an eligible Act 1-3 boss (including undefeated earlier-act bosses or
 * re-opening The PR while the second ending is still locked), respecting one-minigame-at-a-time.
 */
export function startBossById(state: GameState, bossId: string): StepResult {
  const boss = getActBoss(bossId);
  if (boss === undefined) return reject(state, "StartBoss", "not_found");
  if (hasBlockingMinigame(state)) return reject(state, "StartBoss", "already_active");
  if (state.bossRetryCooldownSec > 0) return reject(state, "StartBoss", "invalid_state");
  if (!isBossTicketReached(state, boss)) return reject(state, "StartBoss", "locked");
  if (!isBossStartable(state, boss)) return reject(state, "StartBoss", "invalid_state");
  return startBoss(state, boss);
}

function completeEnding(state: GameState, endingId: GameEndingId): StepResult {
  const endingDef = getGameEnding(endingId);
  if (endingDef === undefined) return { state, events: [] };
  const prevUnlocked = state.ending?.unlockedEndingIds ?? [];
  const unlockedEndingIds = prevUnlocked.includes(endingId)
    ? prevUnlocked
    : [...prevUnlocked, endingId];
  const ending: EndingState = {
    chosenEndingId: endingId,
    unlockedEndingIds,
    endlessUnlocked: endingDef.unlocksEndless,
    endlessActive: state.ending?.endlessActive ?? false,
    reachedAtSec: state.clock.elapsedSec,
  };
  const stats =
    state.stats.v1ClearSec === null
      ? {
          ...state.stats,
          v1ClearSec: state.clock.elapsedSec,
          v1Incidents: state.stats.incidentsSurvived,
          v1BugsShipped: state.stats.bugsShipped,
          v1EndingId: endingId,
        }
      : state.stats;
  const withEnding: GameState = { ...state, ending, stats };
  const epilogue = mergeResult(
    [{ type: "EndingReached", endingId }],
    triggerSquawk(withEnding, { kind: "ending_beat", endingId }),
  );
  return mergeResult(epilogue.events, triggerSquawk(epilogue.state, { kind: "v2_hook" }));
}

function completeBossVictory(state: GameState, bossDef: BossEventDef): StepResult {
  const scaledDollars = Math.round(effectiveDollarsPerSec(state) * bossDef.rewardIncomeSeconds);
  const rewardDollars = dollars(Math.max(ACT23_TUNING.boss.minRewardDollars, scaledDollars));
  const defeatedBossIds = state.defeatedBossIds.includes(bossDef.id)
    ? state.defeatedBossIds
    : [...state.defeatedBossIds, bossDef.id];
  const rewarded: GameState = {
    ...state,
    boss: null,
    defeatedBossIds,
    currencies: {
      ...state.currencies,
      dollars: addDollars(state.currencies.dollars, rewardDollars),
      xp: addXp(state.currencies.xp, bossDef.rewardXp),
      lessons: addLessons(state.currencies.lessons, bossDef.rewardLessons),
    },
  };
  const event: DomainEvent = {
    type: "BossCompleted",
    bossId: bossDef.id,
    victory: true,
    rewardDollars,
    rewardXp: bossDef.rewardXp,
    rewardLessons: bossDef.rewardLessons,
    collectibleId: bossDef.guaranteedCollectibleId,
  };
  return mergeResult(
    [event],
    triggerSquawk(
      rewarded,
      { kind: "boss_victory", bossId: bossDef.id },
      { users: rewarded.product.users },
    ),
  );
}

/** Advances progress on the active Act boss minigame; pays rewards and victory beat on completion. */
export function triggerBossAction(state: GameState): StepResult {
  const active = state.boss;
  if (active === null) return reject(state, "TriggerBossAction", "not_found");
  if (active.awaitFinaleChoice) return reject(state, "TriggerBossAction", "invalid_stage");

  const nextProgress = active.progress + 1;
  if (nextProgress < active.target) {
    const nextStage = Math.min(
      active.totalStages,
      Math.floor((nextProgress / active.target) * active.totalStages) + 1,
    );
    return {
      state: { ...state, boss: { ...active, progress: nextProgress, stage: nextStage } },
      events: [],
    };
  }
  const bossDef = getActBoss(active.bossId);
  if (bossDef === undefined) {
    return { state: { ...state, boss: null }, events: [] };
  }
  const victory = completeBossVictory(state, bossDef);
  if (bossDef.id === THE_PR_BOSS_ID) {
    return mergeResult(victory.events, completeEnding(victory.state, "ending_review_true"));
  }
  return victory;
}

/** Handles the Act 3 finale decision on The PR (10,482 files changed): blind LGTM vs Review gauntlet. */
export function chooseFinaleEnding(state: GameState, choice: FinaleEndingChoice): StepResult {
  const active = state.boss;
  if (active?.bossId !== THE_PR_BOSS_ID || !active.awaitFinaleChoice) {
    return reject(state, "ChooseFinaleEnding", "invalid_state");
  }
  const targetEnding: GameEndingId =
    choice === "review" ? "ending_review_true" : "ending_lgtm_chaos";
  if (state.ending?.unlockedEndingIds.includes(targetEnding)) {
    return { state: { ...state, boss: null }, events: [] };
  }
  if (choice === "review") {
    return {
      state: { ...state, boss: { ...active, awaitFinaleChoice: false } },
      events: [],
    };
  }
  const bossDef = getActBoss(THE_PR_BOSS_ID);
  if (bossDef === undefined) return reject(state, "ChooseFinaleEnding", "not_found");
  const victory = completeBossVictory(state, bossDef);
  return mergeResult(victory.events, completeEnding(victory.state, "ending_lgtm_chaos"));
}

/** Enters Endless mode once either V1 story ending has been reached. */
export function enterEndlessMode(state: GameState): StepResult {
  if (!state.ending?.endlessUnlocked) {
    return reject(state, "EnterEndlessMode", "locked");
  }
  if (state.ending.endlessActive) return { state, events: [] };
  return {
    state: { ...state, ending: { ...state.ending, endlessActive: true } },
    events: [],
  };
}

function expireActiveBoss(state: GameState, active: ActiveBossState): StepResult {
  const failEvent: DomainEvent = {
    type: "BossCompleted",
    bossId: active.bossId,
    victory: false,
    rewardDollars: dollars(0),
    rewardXp: xp(0),
    rewardLessons: lessons(0),
    collectibleId: null,
  };
  if (active.bossId === THE_PR_BOSS_ID) {
    const rearmed: ActiveBossState = {
      ...active,
      remainingSec: active.durationSec,
      stage: 1,
      progress: 0,
      awaitFinaleChoice: true,
    };
    return { state: { ...state, boss: rearmed }, events: [failEvent] };
  }
  return {
    state: { ...state, boss: null, bossRetryCooldownSec: ACT23_TUNING.boss.retryCooldownSec },
    events: [failEvent],
  };
}

/** Advances the active Act boss timer (paused while awaiting the Act 3 finale choice) and spawns due bosses. */
export function tickBoss(state: GameState, dt: Seconds): StepResult {
  const active = state.boss;
  if (active === null) {
    if (state.bossRetryCooldownSec > 0) {
      const remaining = seconds(Math.max(0, state.bossRetryCooldownSec - dt));
      const cooled: GameState = { ...state, bossRetryCooldownSec: remaining };
      return remaining > 0 ? { state: cooled, events: [] } : maybeStartActBoss(cooled);
    }
    return maybeStartActBoss(state);
  }
  if (active.awaitFinaleChoice) return { state, events: [] };

  const remainingSec = seconds(Math.max(0, active.remainingSec - dt));
  if (remainingSec > 0) {
    return { state: { ...state, boss: { ...active, remainingSec } }, events: [] };
  }
  return expireActiveBoss(state, active);
}
