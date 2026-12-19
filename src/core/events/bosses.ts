import { ACT_BOSSES, getActBoss } from "../content/act23/bosses-endings";
import type { BossEventDef } from "../content/act23/schemas-act23";
import { ACT23_TUNING } from "../content/act23/tuning-act23";
import type { ActiveBossState, FinaleEndingChoice } from "../domain-types";
import { hasBlockingMinigame } from "../editor/merge-conflict";
import type { DomainEvent } from "../events";
import { effectiveDollarsPerSec } from "../formulas";
import { computeBossTarget } from "../formulas-v1";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addDollars, addLessons, addXp, dollars, lessons, seconds, xp } from "../units";
import type { Seconds } from "../units";
import { buildAuditSecretLines, evaluateAuditBossTapLine, scrubNextSecretLine } from "./boss-audit";
import {
  ENDLESS_BOSS_SHIP_CADENCE,
  isBossStartable,
  isBossTicketReached,
  nextDueEndlessBoss,
  shouldAutoTriggerQ4Demo,
  sprintWithQ4DemoBoost,
  THE_PR_BOSS_ID,
} from "./boss-availability";
import { completeEnding, enterEndlessMode, resolveFinaleChoice } from "./boss-finale";

export { computeBossTarget } from "../formulas-v1";
export { enterEndlessMode };

function buildActiveBoss(
  state: GameState,
  boss: BossEventDef,
  target: number,
): { readonly boss: ActiveBossState; readonly rngState: GameState["rng"] } {
  const baseBoss: ActiveBossState = {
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
  if (boss.minigameKind !== "audit_secret_hunt") {
    return { boss: baseBoss, rngState: state.rng };
  }
  const built = buildAuditSecretLines(state.rng, target);
  return {
    boss: { ...baseBoss, secretLines: built.lines },
    rngState: built.rngState,
  };
}

/** Starts a specific Act boss encounter cleanly and fires its Squawk warning beat. */
export function startBoss(state: GameState, boss: BossEventDef): StepResult {
  const target = computeBossTarget(state, boss);
  const built = buildActiveBoss(state, boss, target);
  const firedBeatIds = state.story.firedBeatIds.includes(boss.storyBeatId)
    ? state.story.firedBeatIds
    : [...state.story.firedBeatIds, boss.storyBeatId];
  const next: GameState = {
    ...state,
    rng: built.rngState,
    boss: built.boss,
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

function maybeAnnounceOrTriggerAct1Boss(state: GameState): StepResult {
  const ready = ACT_BOSSES.find(
    (boss) =>
      boss.act === 1 &&
      !state.defeatedBossIds.includes(boss.id) &&
      isBossTicketReached(state, boss),
  );
  if (ready === undefined) return { state, events: [] };
  if (!hasBlockingMinigame(state) && shouldAutoTriggerQ4Demo(state, ready)) {
    return startBoss(state, ready);
  }
  if (state.story.firedBeatIds.includes(ready.storyBeatId)) return { state, events: [] };
  const marked: GameState = {
    ...state,
    story: { ...state.story, firedBeatIds: [...state.story.firedBeatIds, ready.storyBeatId] },
  };
  return triggerSquawk(marked, { kind: "boss_start", bossId: ready.id });
}

function startDueEndlessBoss(state: GameState): StepResult {
  const endlessDue = nextDueEndlessBoss(state);
  if (endlessDue === undefined) return { state, events: [] };
  const endless = {
    ...state.v9.endless,
    endlessBossIndex: state.v9.endless.endlessBossIndex + 1,
    nextEndlessBossAtShipCount: state.stats.ticketsShipped + ENDLESS_BOSS_SHIP_CADENCE,
  };
  return startBoss({ ...state, v9: { ...state.v9, endless } }, endlessDue);
}

/** Triggers eligible Act 2-3/Endless bosses, or announces/auto-triggers Act 1 Q4 Demo cleanly. */
export function maybeStartActBoss(state: GameState): StepResult {
  if (state.clock.act === 1) return maybeAnnounceOrTriggerAct1Boss(state);
  if (hasBlockingMinigame(state) || state.bossRetryCooldownSec > 0) return { state, events: [] };
  const candidate = ACT_BOSSES.find(
    (boss) =>
      boss.act === state.clock.act &&
      !state.defeatedBossIds.includes(boss.id) &&
      isBossTicketReached(state, boss),
  );
  return candidate !== undefined ? startBoss(state, candidate) : startDueEndlessBoss(state);
}

/** Explicitly starts an eligible Act 1-3 boss respecting one-minigame-at-a-time. */
export function startBossById(state: GameState, bossId: string): StepResult {
  const boss = getActBoss(bossId);
  if (boss === undefined) return reject(state, "StartBoss", "not_found");
  if (hasBlockingMinigame(state)) return reject(state, "StartBoss", "already_active");
  if (state.bossRetryCooldownSec > 0) return reject(state, "StartBoss", "invalid_state");
  if (!isBossTicketReached(state, boss)) return reject(state, "StartBoss", "locked");
  if (!isBossStartable(state, boss)) return reject(state, "StartBoss", "invalid_state");
  return startBoss(state, boss);
}

function resolveBossRewards(state: GameState, bossDef: BossEventDef) {
  const alreadyDefeated =
    state.defeatedBossIds.includes(bossDef.id) && bossDef.endlessRepeatable !== true;
  if (alreadyDefeated) {
    return {
      alreadyDefeated: true,
      rewardDollars: dollars(0),
      rewardXp: xp(0),
      rewardLessons: lessons(0),
      collectibleId: null,
    };
  }
  const scaledDollars = Math.round(effectiveDollarsPerSec(state) * bossDef.rewardIncomeSeconds);
  return {
    alreadyDefeated: false,
    rewardDollars: dollars(Math.max(ACT23_TUNING.boss.minRewardDollars, scaledDollars)),
    rewardXp: bossDef.rewardXp,
    rewardLessons: bossDef.rewardLessons,
    collectibleId: bossDef.guaranteedCollectibleId,
  };
}

function completeBossVictory(state: GameState, bossDef: BossEventDef): StepResult {
  const rewards = resolveBossRewards(state, bossDef);
  const defeatedBossIds = rewards.alreadyDefeated
    ? state.defeatedBossIds
    : [...state.defeatedBossIds, bossDef.id];
  const rewarded: GameState = {
    ...state,
    boss: null,
    defeatedBossIds,
    sprint: sprintWithQ4DemoBoost(state, bossDef),
    currencies: {
      ...state.currencies,
      dollars: addDollars(state.currencies.dollars, rewards.rewardDollars),
      xp: addXp(state.currencies.xp, rewards.rewardXp),
      lessons: addLessons(state.currencies.lessons, rewards.rewardLessons),
    },
    stats: { ...state.stats, lifetimeXp: addXp(state.stats.lifetimeXp, rewards.rewardXp) },
  };
  const event: DomainEvent = {
    type: "BossCompleted",
    bossId: bossDef.id,
    victory: true,
    rewardDollars: rewards.rewardDollars,
    rewardXp: rewards.rewardXp,
    rewardLessons: rewards.rewardLessons,
    collectibleId: rewards.collectibleId,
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
    const secretLines = scrubNextSecretLine(active.secretLines);
    return {
      state: {
        ...state,
        boss: {
          ...active,
          progress: nextProgress,
          stage: nextStage,
          ...(secretLines !== undefined ? { secretLines } : {}),
        },
      },
      events: [],
    };
  }
  const bossDef = getActBoss(active.bossId);
  if (bossDef === undefined) return { state: { ...state, boss: null }, events: [] };
  const victory = completeBossVictory(state, bossDef);
  if (bossDef.id === THE_PR_BOSS_ID) {
    return mergeResult(victory.events, completeEnding(victory.state, "ending_review_true"));
  }
  return victory;
}

/** Taps a specific code line during The Audit secret-spotting boss takeover. */
export function bossTapLine(state: GameState, lineIndex: number): StepResult {
  const outcome = evaluateAuditBossTapLine(state, lineIndex);
  if (outcome.kind === "result") return outcome.stepResult;
  if (outcome.kind === "expired") {
    return mergeResult(outcome.events, expireActiveBoss(outcome.state, outcome.active));
  }
  const bossDef = getActBoss(outcome.state.boss?.bossId ?? "");
  if (bossDef === undefined) {
    return { state: { ...outcome.state, boss: null }, events: outcome.events };
  }
  return mergeResult(outcome.events, completeBossVictory(outcome.state, bossDef));
}

/** Handles the Act 3 finale decision on The PR (10,482 files changed): blind LGTM vs Review gauntlet. */
export function chooseFinaleEnding(state: GameState, choice: FinaleEndingChoice): StepResult {
  return resolveFinaleChoice(state, choice, completeBossVictory);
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
