/**
 * Guided Tutorial & First-Run Hints (pure): a 6-step interactive Act 1 walkthrough (Prompt →
 * LGTM vs Review → Line Review → Open PR → Merge to Prod → First Upgrade) plus a later Flow State
 * tip. Every step explains *what* to tap and *why* it matters, advances automatically when the
 * player does it, can be dismissed one step at a time (`×`) or skipped entirely (`Skip`), and
 * persists via `DismissTutorialStep` + `CompleteTutorialIntro`. Act 2+ veterans never see them.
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
  | "first-merge"
  | "first-upgrade"
  | "first-flow";

/** Which control pulses while the step is active (`data-hint` on the layout). */
export type FirstRunHintTarget = "primary" | "verdict" | "review" | "upgrade" | "flow";

/** Progress indicator for the 6-step walkthrough (null for the later standalone Flow tip). */
export interface GuideStepProgress {
  readonly current: number;
  readonly total: number;
}

/** View model for the single visible walkthrough card. */
export interface FirstRunHint {
  readonly id: FirstRunHintId;
  readonly kicker: string;
  readonly title: string;
  readonly caption: string;
  readonly target: FirstRunHintTarget;
  readonly step: GuideStepProgress | null;
  /** Null = stays until the player acts, dismisses, or skips; ms = optional auto-retire. */
  readonly autoDismissMs: number | null;
}

export const GUIDE_STEP_TOTAL = 6;
/** Max words for the body sentence so every card stays crisp and scannable on 360px phones. */
export const HINT_MAX_WORDS = 24;

const PROMPT_HINT: FirstRunHint = {
  id: "first-prompt",
  kicker: "Step 1/6 · Prompt",
  title: "Prompt your AI to write code",
  caption: "Day 1 at Bluefin. Tap Prompt (Space) — spends 2 ◆ tokens to stream PR #1's change.",
  target: "primary",
  step: { current: 1, total: GUIDE_STEP_TOTAL },
  autoDismissMs: null,
};
const VERDICT_HINT: FirstRunHint = {
  id: "first-verdict",
  kicker: "Step 2/6 · Ship or Check",
  title: "LGTM for cash — or Review for XP",
  caption: "LGTM (Space) pays instant cash but risks bugs. Review (R) spends 1 ◆ to earn XP.",
  target: "verdict",
  step: { current: 2, total: GUIDE_STEP_TOTAL },
  autoDismissMs: null,
};
const REVIEW_HINT: FirstRunHint = {
  id: "first-review",
  kicker: "Step 3/6 · Line Review",
  title: "Tap Review to scan each line",
  caption: "Each tap checks the next line — bugs fix automatically (+15 XP), clean code +4 XP.",
  target: "review",
  step: { current: 3, total: GUIDE_STEP_TOTAL },
  autoDismissMs: null,
};
const PR_READY_HINT: FirstRunHint = {
  id: "first-pr-ready",
  kicker: "Step 4/6 · Open PR",
  title: "Open PR #1 to ship your work",
  caption: "Every change is in! Tap Commit & Open PR #1 (Space) to start the CI → Prod track.",
  target: "primary",
  step: { current: 4, total: GUIDE_STEP_TOTAL },
  autoDismissMs: null,
};
const MERGE_HINT: FirstRunHint = {
  id: "first-merge",
  kicker: "Step 5/6 · Ship to Prod",
  title: "Merge PR #1 to earn live $/min",
  caption: "Wait for Merge, then tap Merge (Space) — shipped PRs add real users paying $/min.",
  target: "primary",
  step: { current: 5, total: GUIDE_STEP_TOTAL },
  autoDismissMs: null,
};
const UPGRADE_HINT: FirstRunHint = {
  id: "first-upgrade",
  kicker: "Step 6/6 · Scale Up",
  title: "Buy your first upgrade",
  caption: "Tap the gold Quick-Buy bar (or Upgrades) to grow diff size, tokens, and automation.",
  target: "upgrade",
  step: { current: 6, total: GUIDE_STEP_TOTAL },
  autoDismissMs: null,
};
const FLOW_HINT: FirstRunHint = {
  id: "first-flow",
  kicker: "Tip · Flow State",
  title: "Coffee full — activate Flow State!",
  caption: "Tap the glowing mug for 3× streaming speed and half token cost.",
  target: "flow",
  step: null,
  autoDismissMs: null,
};

export const GUIDED_STEP_IDS: readonly FirstRunHintId[] = [
  "first-prompt",
  "first-verdict",
  "first-review",
  "first-pr-ready",
  "first-merge",
  "first-upgrade",
];

export const FIRST_RUN_HINTS: readonly FirstRunHint[] = [
  PROMPT_HINT,
  VERDICT_HINT,
  REVIEW_HINT,
  PR_READY_HINT,
  MERGE_HINT,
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
  if (state.editor.hunks.some((h) => h.status === "reviewing")) {
    return isDismissed(state, REVIEW_HINT.id) ? null : REVIEW_HINT;
  }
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

/** PR #1 is on the CI → Prod conveyor and has not shipped yet. */
function isFirstPrInFlight(state: GameState): boolean {
  return state.stats.careerTicketsShipped === 0 && state.pipeline.pullRequests.length > 0;
}

/** Contextual & follow-through steps in priority order: active action first, then meta loop. */
function contextHint(state: GameState): FirstRunHint | null {
  const candidates: readonly (readonly [FirstRunHint, () => boolean])[] = [
    [REVIEW_HINT, () => canTeachReview(state)],
    [PR_READY_HINT, () => isFirstPrReady(state)],
    [MERGE_HINT, () => isFirstPrInFlight(state)],
    [UPGRADE_HINT, () => buildQuickBuy(state).affordable],
    [FLOW_HINT, () => canTriggerFlow(state)],
  ];
  const match = candidates.find(([hint, applies]) => !isDismissed(state, hint.id) && applies());
  return match ? match[0] : null;
}

const KEYCAP_SUFFIX = /\s*\((?:Space|R)\)/g;

function hasKeyboardEvidence(): boolean {
  return typeof document !== "undefined" && document.documentElement.dataset["kbd"] === "1";
}

function adaptHintCopy(hint: FirstRunHint | null, isKeyboard: boolean): FirstRunHint | null {
  if (hint === null || isKeyboard) return hint;
  const caption = hint.caption.replace(KEYCAP_SUFFIX, "");
  return caption === hint.caption ? hint : { ...hint, caption };
}

/** Picks the active guided step or tip to show right now, or null (Act 2+ veterans never see it). */
export function selectFirstRunHint(
  state: GameState,
  isKeyboard: boolean = hasKeyboardEvidence(),
): FirstRunHint | null {
  if (state.clock.act > 1) return null;
  if (pickTakeover(state, true) !== null) return null;
  const intro = isTutorialIntroCompleted(state) ? null : introHint(state);
  return adaptHintCopy(intro ?? contextHint(state), isKeyboard);
}

const VERDICT_EVENTS: ReadonlySet<DomainEvent["type"]> = new Set([
  "HunkAccepted",
  "ReviewStarted",
  "BugCaught",
  "ReviewCompletedClean",
]);

/** The event types that mean "the player completed the step this card teaches". */
const RESOLVING_EVENTS: Readonly<Record<FirstRunHintId, ReadonlySet<DomainEvent["type"]>>> = {
  "first-prompt": new Set(["HunkStreamed"]),
  "first-verdict": VERDICT_EVENTS,
  "first-review": new Set(["ReviewLineChecked", "BugCaught", "ReviewCompletedClean"]),
  "first-pr-ready": new Set(["PrOpened"]),
  "first-merge": new Set(["TicketShipped"]),
  "first-upgrade": new Set(["UpgradePurchased"]),
  "first-flow": new Set(["FlowStateActivated"]),
};

/** Commands that dismiss the entire 6-step guided walkthrough cleanly in one tap ("Skip"). */
export function skipGuideCommands(state: GameState): readonly Command[] {
  const out: Command[] = [];
  for (const stepId of GUIDED_STEP_IDS) {
    if (!isDismissed(state, stepId)) out.push({ type: "DismissTutorialStep", stepId });
  }
  if (!state.tutorial.introCompleted) out.push({ type: "CompleteTutorialIntro" });
  return out;
}

/**
 * Commands that resolve steps this frame: each step persists as seen the first time its action
 * happens, and the first LGTM/Review verdict also marks the opening intro complete for core gating.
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
