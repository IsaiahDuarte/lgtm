/**
 * First-run hints (pure): six one-line contextual nudges for Act 1. Two intro steps teach the core
 * loop (first Prompt, first LGTM vs Review) and four appear the first time a new mechanic is in play
 * (the line-by-line Review, a PR ready to open, an affordable upgrade, a full coffee mug). Each is a
 * ≤ 11-word caption plus a pulse on one control; each resolves itself when the player acts, can be
 * dismissed with ×, and is persisted via `DismissTutorialStep`. Act 2+ veterans never see them.
 */
import type { Command } from "../core/commands";
import type { DomainEvent } from "../core/events";
import {
  canTriggerFlow,
  getDerivedStats,
  isTutorialIntroCompleted,
} from "../core/selectors/selectors";
import type { GameState } from "../core/state";
import { buildQuickBuy } from "./quick-buy-model";
import { pickTakeover } from "./takeover-model";

/** Stable step ids persisted in `state.tutorial.dismissedStepIds`. */
export type FirstRunHintId =
  | "first-prompt"
  | "first-verdict"
  | "first-review"
  | "first-pr-ready"
  | "first-upgrade"
  | "first-flow";
/** Which control pulses while the hint is up (`data-hint` on the layout). */
export type FirstRunHintTarget = "primary" | "verdict" | "review" | "upgrade" | "flow";

/** View model for the single visible hint. */
export interface FirstRunHint {
  readonly id: FirstRunHintId;
  readonly caption: string;
  readonly target: FirstRunHintTarget;
  /** Contextual hints retire themselves after this long on screen; intro steps wait for the player. */
  readonly autoDismissMs: number | null;
}

/** How long a contextual hint stays up before it is persisted as seen. */
export const CONTEXT_HINT_MS = 12_000;

const PROMPT_HINT: FirstRunHint = {
  id: "first-prompt",
  caption: "Tap Prompt to generate your first code change",
  target: "primary",
  autoDismissMs: null,
};
const VERDICT_HINT: FirstRunHint = {
  id: "first-verdict",
  caption: "LGTM pays cash ($) · Review spends 1◆ for XP",
  target: "verdict",
  autoDismissMs: null,
};
const REVIEW_HINT: FirstRunHint = {
  id: "first-review",
  caption: "Tap Review to check each line — bugs fix automatically",
  target: "review",
  autoDismissMs: CONTEXT_HINT_MS,
};
const PR_READY_HINT: FirstRunHint = {
  id: "first-pr-ready",
  caption: "All changes in — Open PR to ship & earn $/min",
  target: "primary",
  autoDismissMs: CONTEXT_HINT_MS,
};
const UPGRADE_HINT: FirstRunHint = {
  id: "first-upgrade",
  caption: "Upgrade ready — buy one to scale faster",
  target: "upgrade",
  autoDismissMs: CONTEXT_HINT_MS,
};
const FLOW_HINT: FirstRunHint = {
  id: "first-flow",
  caption: "Coffee full! Tap the mug for 3× speed & half tokens",
  target: "flow",
  autoDismissMs: CONTEXT_HINT_MS,
};

/** Max words per caption (one glance; punctuation-only tokens such as `(+$)` do not count). */
export const HINT_MAX_WORDS = 11;
export const FIRST_RUN_HINTS: readonly FirstRunHint[] = [
  PROMPT_HINT,
  VERDICT_HINT,
  REVIEW_HINT,
  PR_READY_HINT,
  UPGRADE_HINT,
  FLOW_HINT,
];

function isDismissed(state: GameState, id: FirstRunHintId): boolean {
  return state.tutorial.dismissedStepIds.includes(id);
}

function hasUnreviewedPending(state: GameState): boolean {
  return state.editor.hunks.some((h) => h.status === "pending" && !h.reviewedByPlayer);
}

function introHint(state: GameState): FirstRunHint | null {
  if (hasUnreviewedPending(state)) {
    return isDismissed(state, VERDICT_HINT.id) ? null : VERDICT_HINT;
  }
  if (isDismissed(state, PROMPT_HINT.id) || state.editor.hunks.length > 0) return null;
  return PROMPT_HINT;
}

/** A change is mid-review, or (after the intro) one is waiting that Review can afford to check. */
function canTeachReview(state: GameState): boolean {
  if (state.editor.hunks.some((hunk) => hunk.status === "reviewing")) return true;
  const canAfford = state.currencies.tokens >= getDerivedStats(state).reviewTokenCost;
  return isTutorialIntroCompleted(state) && hasUnreviewedPending(state) && canAfford;
}

/** The very first ticket has every change approved and the pipeline is empty: Open PR is next. */
function isFirstPrReady(state: GameState): boolean {
  if (state.stats.careerTicketsShipped > 0 || state.pipeline.pullRequests.length > 0) return false;
  if (state.sprint.activeTicketId === null) return false;
  const { hunksCommittedInTicket, hunksRequiredForTicket } = state.sprint;
  return (
    hunksCommittedInTicket + state.editor.hunksAcceptedSinceLastCommit >= hunksRequiredForTicket
  );
}

/** Contextual hints in priority order: the thing under the thumb first, then the meta loop. */
function contextHint(state: GameState): FirstRunHint | null {
  if (pickTakeover(state, true) !== null) return null;
  const candidates: readonly (readonly [FirstRunHint, () => boolean])[] = [
    [REVIEW_HINT, () => canTeachReview(state)],
    [PR_READY_HINT, () => isFirstPrReady(state)],
    [FLOW_HINT, () => canTriggerFlow(state)],
    [UPGRADE_HINT, () => buildQuickBuy(state).affordable],
  ];
  const match = candidates.find(([hint, applies]) => !isDismissed(state, hint.id) && applies());
  return match ? match[0] : null;
}

/** Picks the hint to show right now, or null (Act 2+ veterans never see hints). */
export function selectFirstRunHint(state: GameState): FirstRunHint | null {
  if (state.clock.act > 1) return null;
  const intro = isTutorialIntroCompleted(state) ? null : introHint(state);
  return intro ?? contextHint(state);
}

const VERDICT_EVENTS: ReadonlySet<DomainEvent["type"]> = new Set([
  "HunkAccepted",
  "ReviewStarted",
  "BugCaught",
  "ReviewCompletedClean",
]);

/** The event types that mean "the player did the thing this hint teaches". */
const RESOLVING_EVENTS: Readonly<Record<FirstRunHintId, ReadonlySet<DomainEvent["type"]>>> = {
  "first-prompt": new Set(["HunkStreamed"]),
  "first-verdict": VERDICT_EVENTS,
  "first-review": new Set(["ReviewLineChecked", "BugCaught", "ReviewCompletedClean"]),
  "first-pr-ready": new Set(["PrOpened"]),
  "first-upgrade": new Set(["UpgradePurchased"]),
  "first-flow": new Set(["FlowStateActivated"]),
};

/**
 * Commands that resolve hints this frame: each hint is dismissed the first time its action
 * happens (seen or not), and the first LGTM/Review verdict also completes the intro.
 */
export function hintCommandsForEvents(
  state: GameState,
  events: readonly DomainEvent[],
): readonly Command[] {
  if (state.clock.act > 1 || events.length === 0) return [];
  const types = new Set(events.map((event) => event.type));
  const out: Command[] = [];
  for (const hint of FIRST_RUN_HINTS) {
    if (isDismissed(state, hint.id)) continue;
    if ([...RESOLVING_EVENTS[hint.id]].some((type) => types.has(type))) {
      out.push({ type: "DismissTutorialStep", stepId: hint.id });
    }
  }
  const verdict = [...VERDICT_EVENTS].some((type) => types.has(type));
  if (verdict && !state.tutorial.introCompleted) out.push({ type: "CompleteTutorialIntro" });
  return out;
}
