/**
 * First-run hints (pure): at most two quiet nudges for brand-new players — "first Prompt" and
 * "first LGTM vs Review". Each is a ≤ 6-word caption plus a pulse on one dock button. Hints never
 * appear once `isTutorialIntroCompleted(state)` is true and auto-dismiss on the matching action.
 */
import type { Command } from "../core/commands";
import type { DomainEvent } from "../core/events";
import { isTutorialIntroCompleted } from "../core/selectors/selectors";
import type { GameState } from "../core/state";

/** Stable step ids persisted in `state.tutorial.dismissedStepIds`. */
export type FirstRunHintId = "first-prompt" | "first-verdict";
/** Which dock control pulses while the hint is up. */
export type FirstRunHintTarget = "primary" | "verdict";

/** View model for the single visible hint. */
export interface FirstRunHint {
  readonly id: FirstRunHintId;
  readonly caption: string;
  readonly target: FirstRunHintTarget;
}

const PROMPT_HINT: FirstRunHint = {
  id: "first-prompt",
  caption: "Tap Prompt to write code",
  target: "primary",
};
const VERDICT_HINT: FirstRunHint = {
  id: "first-verdict",
  caption: "LGTM ships · Review catches bugs",
  target: "verdict",
};

/** Max words per caption (5-second test). */
export const HINT_MAX_WORDS = 6;
export const FIRST_RUN_HINTS: readonly FirstRunHint[] = [PROMPT_HINT, VERDICT_HINT];

function isDismissed(state: GameState, id: FirstRunHintId): boolean {
  return state.tutorial.dismissedStepIds.includes(id);
}

function hasUnreviewedPending(state: GameState): boolean {
  return state.editor.hunks.some((h) => h.status === "pending" && !h.reviewedByPlayer);
}

/** Picks the hint to show right now, or null (never after the intro is completed). */
export function selectFirstRunHint(state: GameState): FirstRunHint | null {
  if (isTutorialIntroCompleted(state)) return null;
  if (hasUnreviewedPending(state)) {
    return isDismissed(state, VERDICT_HINT.id) ? null : VERDICT_HINT;
  }
  if (isDismissed(state, PROMPT_HINT.id) || state.editor.hunks.length > 0) return null;
  return PROMPT_HINT;
}

const VERDICT_EVENTS: ReadonlySet<DomainEvent["type"]> = new Set([
  "HunkAccepted",
  "ReviewStarted",
  "BugCaught",
  "ReviewCompletedClean",
]);

/**
 * Commands that resolve hints this frame: the first `HunkStreamed` dismisses the Prompt hint; the
 * first LGTM/Review verdict dismisses the verdict hint and completes the intro.
 */
export function hintCommandsForEvents(
  state: GameState,
  events: readonly DomainEvent[],
): readonly Command[] {
  if (state.tutorial.introCompleted) return [];
  const out: Command[] = [];
  const prompted = events.some((e) => e.type === "HunkStreamed");
  if (prompted && !isDismissed(state, PROMPT_HINT.id)) {
    out.push({ type: "DismissTutorialStep", stepId: PROMPT_HINT.id });
  }
  if (events.some((e) => VERDICT_EVENTS.has(e.type))) {
    if (!isDismissed(state, VERDICT_HINT.id)) {
      out.push({ type: "DismissTutorialStep", stepId: VERDICT_HINT.id });
    }
    out.push({ type: "CompleteTutorialIntro" });
  }
  return out;
}
