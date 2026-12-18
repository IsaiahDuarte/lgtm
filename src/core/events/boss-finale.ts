import { getActBoss, getGameEnding } from "../content/act23/bosses-endings";
import type { BossEventDef } from "../content/act23/schemas-act23";
import type { EndingState, FinaleEndingChoice, GameEndingId } from "../domain-types";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { THE_PR_BOSS_ID } from "./boss-availability";

/** Records a chosen V1 ending, unlocks Endless mode, and fires epilogue + Priya V2 hook. */
export function completeEnding(state: GameState, endingId: GameEndingId): StepResult {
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

/** Handles the Act 3 finale decision on The PR (10,482 files changed): blind LGTM vs Review gauntlet. */
export function resolveFinaleChoice(
  state: GameState,
  choice: FinaleEndingChoice,
  completeBossVictory: (state: GameState, bossDef: BossEventDef) => StepResult,
): StepResult {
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
