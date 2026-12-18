import { ACT23_TUNING } from "../content/act23/tuning-act23";
import { BUG_TYPES } from "../content/bugs";
import { MERGE_CONFLICT_TEMPLATES } from "../content/merge-conflicts";
import type { MergeConflictTemplateDef } from "../content/schemas";
import type { HunkBug, MergeConflictSide, MergeConflictState } from "../domain-types";
import type { DomainEvent } from "../events";
import { activeModelDef } from "../formulas";
import { drawFrom } from "../rng";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { allocateEntityId, mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addXp, seconds } from "../units";
import type { Seconds } from "../units";

/** Returns true when any active minigame or warning currently holds exclusive focus. */
export function hasBlockingMinigame(state: GameState): boolean {
  return (
    state.boss !== null ||
    state.mergeConflict !== null ||
    state.events.activeEvent !== null ||
    state.events.pendingWarning !== null
  );
}

function buildConflictState(
  state: GameState,
  pair: MergeConflictTemplateDef,
  correctSide: MergeConflictSide,
  laneA: number,
  laneB: number,
): { readonly state: GameState; readonly conflict: MergeConflictState } {
  const alloc = allocateEntityId(state, "mc");
  const durationSec = ACT23_TUNING.quirks.conflictDurationSec;
  return {
    state: alloc.state,
    conflict: {
      id: alloc.id,
      laneA,
      laneB,
      filePath: pair.filePath,
      oursSnippet: correctSide === "ours" ? pair.cleanSnippet : pair.buggySnippet,
      theirsSnippet: correctSide === "theirs" ? pair.cleanSnippet : pair.buggySnippet,
      correctSide,
      hint: pair.hint,
      contextBefore: pair.contextBefore,
      contextAfter: pair.contextAfter,
      createdAtSec: alloc.state.clock.elapsedSec,
      remainingSec: durationSec,
      durationSec,
    },
  };
}

/** Triggers an interactive Swarm ours/theirs merge conflict when >=2 lanes spawn simultaneously. */
export function maybeTriggerSwarmConflict(
  state: GameState,
  spawnedLanes: readonly number[],
): StepResult {
  if (
    spawnedLanes.length < 2 ||
    activeModelDef(state).quirk !== "conflicts" ||
    hasBlockingMinigame(state)
  ) {
    return { state, events: [] };
  }
  const roll = drawFrom(state.rng, "events", (rng) =>
    rng.nextChance(ACT23_TUNING.quirks.conflictsTriggerChance),
  );
  if (!roll.value) return { state: { ...state, rng: roll.rngState }, events: [] };

  const sideRoll = drawFrom(roll.rngState, "events", (rng) => rng.nextInt(0, 1));
  const snippetRoll = drawFrom(sideRoll.rngState, "events", (rng) =>
    rng.nextInt(0, MERGE_CONFLICT_TEMPLATES.length - 1),
  );
  const pair = MERGE_CONFLICT_TEMPLATES[snippetRoll.value] ?? MERGE_CONFLICT_TEMPLATES[0];

  const correctSide: MergeConflictSide = sideRoll.value === 0 ? "ours" : "theirs";
  const laneA = spawnedLanes[0] ?? 0;
  const laneB = spawnedLanes[1] ?? 1;
  const built = buildConflictState(
    { ...state, rng: snippetRoll.rngState },
    pair,
    correctSide,
    laneA,
    laneB,
  );
  const next: GameState = { ...built.state, mergeConflict: built.conflict };
  const event: DomainEvent = { type: "MergeConflictTriggered", laneA, laneB, resolved: false };
  return mergeResult([event], triggerSquawk(next, { kind: "merge_conflict" }));
}

function injectConflictBug(state: GameState, conflict: MergeConflictState): GameState {
  const bugAlloc = allocateEntityId(state, "bug");
  const bug: HunkBug = {
    id: bugAlloc.id,
    bugType: "agent_wandered",
    severity: BUG_TYPES.agent_wandered.severity,
    lineIndex: 0,
    tell: `Bad merge resolution in ${conflict.filePath}`,
  };
  const targetHunk =
    bugAlloc.state.editor.hunks.find(
      (h) =>
        (h.laneIndex === conflict.laneA || h.laneIndex === conflict.laneB) &&
        h.bug === null &&
        (h.status === "pending" || h.status === "streaming" || h.status === "reviewing"),
    ) ??
    bugAlloc.state.editor.hunks.find(
      (h) =>
        h.bug === null &&
        (h.status === "pending" || h.status === "streaming" || h.status === "reviewing"),
    );
  if (targetHunk !== undefined) {
    const hunks = bugAlloc.state.editor.hunks.map((h) =>
      h.id === targetHunk.id ? { ...h, bug } : h,
    );
    return { ...bugAlloc.state, editor: { ...bugAlloc.state.editor, hunks } };
  }
  return {
    ...bugAlloc.state,
    editor: {
      ...bugAlloc.state.editor,
      pendingPrBugs: [...bugAlloc.state.editor.pendingPrBugs, bug],
    },
  };
}

/** Resolves an active interactive Swarm ours/theirs merge conflict. */
export function resolveMergeConflict(state: GameState, choice: MergeConflictSide): StepResult {
  const conflict = state.mergeConflict;
  if (conflict === null) return reject(state, "ResolveMergeConflict", "not_found");
  const cleared: GameState = { ...state, mergeConflict: null };
  if (choice === conflict.correctSide) {
    const rewarded: GameState = {
      ...cleared,
      currencies: {
        ...cleared.currencies,
        xp: addXp(cleared.currencies.xp, ACT23_TUNING.quirks.conflictBonusXp),
      },
      stats: {
        ...cleared.stats,
        mergeConflictsResolved: cleared.stats.mergeConflictsResolved + 1,
        lifetimeXp: addXp(cleared.stats.lifetimeXp, ACT23_TUNING.quirks.conflictBonusXp),
      },
    };
    return {
      state: rewarded,
      events: [
        {
          type: "MergeConflictTriggered",
          laneA: conflict.laneA,
          laneB: conflict.laneB,
          resolved: true,
        },
      ],
    };
  }
  return { state: injectConflictBug(cleared, conflict), events: [] };
}

/** Counts down an active merge conflict and resolves expiry as the wrong pick so play never deadlocks. */
export function tickMergeConflict(state: GameState, dt: Seconds): GameState {
  const conflict = state.mergeConflict;
  if (conflict === null) return state;
  const remainingSec = seconds(Math.max(0, conflict.remainingSec - dt));
  if (remainingSec > 0) {
    return { ...state, mergeConflict: { ...conflict, remainingSec } };
  }
  const cleared: GameState = { ...state, mergeConflict: null };
  return injectConflictBug(cleared, conflict);
}
