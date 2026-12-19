import { getModelCapabilities } from "../content/catalog";
import { V6_TUNING } from "../content/v6/tuning-v6";
import type { EditorHunk, HunkBug } from "../domain-types";
import { hasBlockingMinigame } from "../editor/merge-conflict";
import { promptCode } from "../editor/prompt";
import type { DomainEvent } from "../events";
import {
  effectiveAgentQueueCap,
  effectivePromptTokenCost,
  effectiveReviewXp,
  effectiveSkimAccuracy,
  hasUpgradeEffect,
} from "../formulas";
import { effectiveAiReviewTokenCost, effectiveAutoPromptIntervalSec } from "../formulas-v1";
import { canPlayerSpotBug, finalizeReviewedHunk, fixHunkLine } from "../review/review-finalize";
import { drawFrom } from "../rng";
import { canPrompt } from "../selectors/selectors";
import type { GameState } from "../state";
import { reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addXp, ratio, seconds, tokens, xp } from "../units";
import type { Ratio, Seconds, Xp } from "../units";
import { getHunkRiskTag } from "./risk-tags";

export { effectivePairAgentLiteChance, tryPairAgentLiteOnCompletedHunks } from "./pair-agent-lite";

/** Returns true when the player owns the Act 1 Prompt Latch upgrade. */
export function hasPromptLatchUpgrade(state: GameState): boolean {
  return hasUpgradeEffect(state, "prompt_latch");
}

/** Returns true when the player owns Sharp Skim (`skim_accuracy`) unlocking Batch Skim. */
export function hasBatchSkimUnlocked(state: GameState): boolean {
  return hasUpgradeEffect(state, "skim_accuracy");
}

/** Toggles Act 1 Prompt Latch on/off (distinct from Workstation full auto-prompt). */
export function togglePromptLatch(state: GameState, enabled?: boolean): StepResult {
  if (!hasPromptLatchUpgrade(state)) return reject(state, "TogglePromptLatch", "locked");
  const nextActive = enabled ?? !state.v9.promptLatchActive;
  if (nextActive && state.currencies.tokens < effectivePromptTokenCost(state)) {
    return reject(state, "TogglePromptLatch", "insufficient_tokens");
  }
  if (state.v9.promptLatchActive === nextActive) return { state, events: [] };
  return {
    state: { ...state, v9: { ...state.v9, promptLatchActive: nextActive } },
    events: [{ type: "PromptLatchToggled", active: nextActive }],
  };
}

function activeEditorHunkCount(state: GameState): number {
  let count = 0;
  for (const hunk of state.editor.hunks) {
    if (hunk.status === "streaming" || hunk.status === "pending" || hunk.status === "reviewing") {
      count += 1;
    }
  }
  return count;
}

/** Auto-prompts while Prompt Latch is active until toggled off or tokens run dry. */
export function tickPromptLatch(state: GameState, dt: Seconds): StepResult {
  if (!state.v9.promptLatchActive) return { state, events: [] };
  const caps = getModelCapabilities(state.model.activeModelId);
  if (caps.autoPrompts || hasBlockingMinigame(state)) return { state, events: [] };

  const cost = effectivePromptTokenCost(state);
  if (state.currencies.tokens < cost) {
    return {
      state: { ...state, v9: { ...state.v9, promptLatchActive: false } },
      events: [{ type: "PromptLatchToggled", active: false }],
    };
  }
  const remaining = seconds(Math.max(0, state.agentAutoPromptCooldownSec - dt));
  if (remaining > 0) {
    return { state: { ...state, agentAutoPromptCooldownSec: remaining }, events: [] };
  }
  if (activeEditorHunkCount(state) >= effectiveAgentQueueCap(state) || !canPrompt(state)) {
    return { state, events: [] };
  }
  const resetCooldown: GameState = {
    ...state,
    agentAutoPromptCooldownSec: effectiveAutoPromptIntervalSec(state),
  };
  const prompted = promptCode(resetCooldown, 0);
  if (prompted.state.currencies.tokens < effectivePromptTokenCost(prompted.state)) {
    return {
      state: { ...prompted.state, v9: { ...prompted.state.v9, promptLatchActive: false } },
      events: [...prompted.events, { type: "PromptLatchToggled", active: false }],
    };
  }
  return prompted;
}

interface SingleSkimOutcome {
  readonly state: GameState;
  readonly events: readonly DomainEvent[];
  readonly caught: boolean;
  readonly missed: boolean;
  readonly xpEarned: Xp;
}

function skimCleanBoilerplate(state: GameState, hunk: EditorHunk): SingleSkimOutcome {
  const cleanXp = effectiveReviewXp(state, "clean");
  const cleanHunk: EditorHunk = { ...hunk, status: "accepted", reviewedByPlayer: true };
  const res = finalizeReviewedHunk(state, cleanHunk, {
    xpEarned: cleanXp,
    caughtBugType: null,
    events: [{ type: "ReviewCompletedClean", hunkId: hunk.id, xpEarned: cleanXp }],
    preserveLgtmStreak: true,
  });
  return { state: res.state, events: res.events, caught: false, missed: false, xpEarned: cleanXp };
}

function finalizeCaughtBoilerplate(
  state: GameState,
  hunk: EditorHunk,
  bug: HunkBug,
): SingleSkimOutcome {
  const catchXp = effectiveReviewXp(state, "skim");
  const fixed: EditorHunk = {
    ...hunk,
    lines: fixHunkLine(hunk.lines, bug.lineIndex),
    bug: null,
    status: "fixed",
    reviewedByPlayer: true,
  };
  const res = finalizeReviewedHunk(state, fixed, {
    xpEarned: catchXp,
    caughtBugType: bug.bugType,
    events: [
      {
        type: "BugCaught",
        hunkId: hunk.id,
        bugType: bug.bugType,
        source: "skim",
        xpEarned: catchXp,
      },
    ],
    preserveLgtmStreak: true,
  });
  return { state: res.state, events: res.events, caught: true, missed: false, xpEarned: catchXp };
}

function skimBuggyBoilerplate(
  state: GameState,
  hunk: EditorHunk,
  bug: HunkBug,
  accuracy: Ratio,
): SingleSkimOutcome {
  const spottable = canPlayerSpotBug(state, bug.bugType);
  const roll = drawFrom(state.rng, "v9", (rng) => rng.nextChance(accuracy));
  const withRng: GameState = { ...state, rng: roll.rngState };
  if (spottable && roll.value) return finalizeCaughtBoilerplate(withRng, hunk, bug);

  const missedHunk: EditorHunk = { ...hunk, status: "accepted", reviewedByPlayer: true };
  const res = finalizeReviewedHunk(withRng, missedHunk, {
    xpEarned: xp(0),
    caughtBugType: null,
    events: [],
    resetEagleStreak: true,
  });
  return { state: res.state, events: res.events, caught: false, missed: true, xpEarned: xp(0) };
}

function runBatchSkimLoop(
  state: GameState,
  targetIds: readonly string[],
  accuracy: Ratio,
): StepResult {
  let current = state;
  const events: DomainEvent[] = [];
  let bugsCaught = 0;
  let bugsMissed = 0;
  let totalXp = xp(0);

  for (const hunkId of targetIds) {
    const live = current.editor.hunks.find((h) => h.id === hunkId && h.status === "pending");
    if (live === undefined) continue;
    const res =
      live.bug === null
        ? skimCleanBoilerplate(current, live)
        : skimBuggyBoilerplate(current, live, live.bug, accuracy);
    current = res.state;
    events.push(...res.events);
    if (res.caught) bugsCaught += 1;
    if (res.missed) bugsMissed += 1;
    totalXp = addXp(totalXp, res.xpEarned);
  }

  events.push({
    type: "BatchSkimCompleted",
    skimmedCount: targetIds.length,
    bugsCaught,
    bugsMissed,
    xpEarned: totalXp,
  });
  return { state: current, events };
}

/**
 * Skims all pending `boilerplate` editor hunks in one batch at `effectiveSkimAccuracy` (60-90%),
 * keeping `logic` and `risky` hunks manual.
 */
export function batchSkimBoilerplate(state: GameState): StepResult {
  if (!hasBatchSkimUnlocked(state)) return reject(state, "BatchSkimBoilerplate", "locked");
  const targetIds = state.editor.hunks
    .filter(
      (h) => h.status === "pending" && !h.reviewedByPlayer && getHunkRiskTag(h) === "boilerplate",
    )
    .map((h) => h.id);
  if (targetIds.length === 0) return reject(state, "BatchSkimBoilerplate", "invalid_state");

  const cost = effectiveAiReviewTokenCost(state);
  if (state.currencies.tokens < cost) {
    return reject(state, "BatchSkimBoilerplate", "insufficient_tokens");
  }
  const spent: GameState =
    cost > 0
      ? {
          ...state,
          currencies: {
            ...state.currencies,
            tokens: tokens(Math.max(0, state.currencies.tokens - cost)),
          },
        }
      : state;
  const accuracy = ratio(Math.min(V6_TUNING.batchSkim.maxAccuracy, effectiveSkimAccuracy(spent)));
  return runBatchSkimLoop(spent, targetIds, accuracy);
}
