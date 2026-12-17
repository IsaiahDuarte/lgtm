/**
 * Pure, DOM-free model for Guided Spotlight Onboarding (`tutorial-coach.ts`).
 * Manages the 4-step first-minute intro (with veteran auto-skip) and 7 one-time contextual
 * unlock tips persisted via `{ type: "DismissTip", tipId }` into `state.tutorial.dismissedTips`.
 */
import { CORE_TUNING } from "../core/content/events";
import type { DomainEvent } from "../core/events";
import { getUpgradeListForCategory } from "../core/selectors/selectors";
import type { GameState } from "../core/state";

export const INTRO_STEP_COUNT = 4;

export type ContextualTipId =
  | "tip_xp_skills"
  | "tip_flow_mug"
  | "tip_rate_limit"
  | "tip_lessons_practices"
  | "tip_trophy"
  | "tip_promotion"
  | "tip_yolo";

export type TutorialTargetId =
  | "dock_primary"
  | "dock_row"
  | "upgrade_first"
  | "tab_skills"
  | "flow_mug"
  | "header_tokens"
  | "tab_practices"
  | "header_trophy"
  | "dock_offer"
  | "risk_switch";

export type PreferredSide = "top" | "bottom" | "left" | "right";

export interface TutorialPromptView {
  readonly key: string;
  readonly kind: "intro" | "tip";
  readonly tipId: ContextualTipId | null;
  readonly stepIndex: number | null;
  readonly message: string;
  readonly target: TutorialTargetId;
  readonly preferredSide: PreferredSide;
  readonly showGotIt: boolean;
}

export interface TutorialProgressState {
  readonly step: number;
  readonly skipped: boolean;
  readonly activeTip: ContextualTipId | null;
  readonly replayMode: boolean;
  readonly replayDismissed: readonly ContextualTipId[];
}

interface TipDef {
  readonly id: ContextualTipId;
  readonly message: string;
  readonly target: TutorialTargetId;
  readonly preferredSide: PreferredSide;
  readonly isTriggered: (state: GameState) => boolean;
}

const INTRO_STEPS: readonly (readonly [TutorialTargetId, PreferredSide, string])[] = [
  [
    "dock_primary",
    "top",
    "Hit Prompt Code (Space) — Quill writes your first diff. Costs 2 tokens.",
  ],
  [
    "dock_row",
    "top",
    "LGTM ships fast (+$), or AI Review (R) spends 1 token to scan for bugs (+XP). Or tap a buggy line free!",
  ],
  ["dock_primary", "top", "Ship your first PR to get real users and passive $/min!"],
  ["upgrade_first", "left", "Buy your first upgrade to speed up Quill!"],
];

const tip = (
  id: ContextualTipId,
  target: TutorialTargetId,
  preferredSide: PreferredSide,
  message: string,
  isTriggered: (state: GameState) => boolean,
): TipDef => ({ id, target, preferredSide, message, isTriggered });

export const CONTEXTUAL_TIPS: readonly TipDef[] = [
  tip(
    "tip_xp_skills",
    "tab_skills",
    "left",
    "You earned XP! Spend it in Skills to boost review speed and bug catching.",
    (s) => s.currencies.xp > 0,
  ),
  tip(
    "tip_flow_mug",
    "flow_mug",
    "bottom",
    "Coffee Flow is 100%! Tap the mug for 3× stream speed and half token cost.",
    (s) => s.flow.meter >= 1 && s.flow.activeRemainingSec <= 0,
  ),
  tip(
    "tip_rate_limit",
    "header_tokens",
    "bottom",
    "Low on tokens! They refill automatically — buy upgrades to raise cap and refill.",
    (s) => s.currencies.tokens <= 2,
  ),
  tip(
    "tip_lessons_practices",
    "tab_practices",
    "left",
    "Postmortem Lessons unlocked! Spend them in Practices for permanent reliability.",
    (s) => s.currencies.lessons > 0 || s.stats.incidentsSurvived >= 1,
  ),
  tip(
    "tip_trophy",
    "header_trophy",
    "bottom",
    "Badge unlocked! Open Career & Trophies to view badges, stats, and leaderboards.",
    (s) => s.achievements.length > 0,
  ),
  tip(
    "tip_promotion",
    "dock_offer",
    "top",
    "Promotion ready! Tap the offer above the dock to advance to Mid-Level (Act 2).",
    (s) =>
      s.clock.act === 1 &&
      s.stats.ticketsShipped >= CORE_TUNING.economy.act1CompletionTickets &&
      s.currencies.xp >= CORE_TUNING.economy.act1PromotionXpRequired,
  ),
  tip(
    "tip_yolo",
    "risk_switch",
    "left",
    "YOLO Mode unlocked! Flip the switch in Tools to auto-accept hunks (watch prod!).",
    (s) => (s.upgrades.tools["yolo_mode_unlock"] ?? 0) > 0,
  ),
];

const TIP_BY_ID = new Map<ContextualTipId, TipDef>(CONTEXTUAL_TIPS.map((t) => [t.id, t]));

function hasAnyUpgradeOwned(state: GameState): boolean {
  const sum = (bag: Readonly<Partial<Record<string, number>>>): number =>
    Object.values(bag).reduce<number>((acc, lv) => acc + (lv ?? 0), 0);
  return sum(state.upgrades.tools) + sum(state.upgrades.skills) + sum(state.upgrades.practices) > 0;
}

/** Creates initial tutorial progress with veteran guard (auto-skips intro if >= 1 ticket shipped). */
export function createTutorialProgress(state: GameState): TutorialProgressState {
  const isVeteran = state.stats.ticketsShipped >= 1 || state.stats.careerTicketsShipped >= 1;
  return {
    step: isVeteran ? INTRO_STEP_COUNT : 0,
    skipped: false,
    activeTip: null,
    replayMode: false,
    replayDismissed: [],
  };
}

/** Resets tutorial progress for Settings / Help "Replay guided tips". */
export function resetTutorialProgress(): TutorialProgressState {
  return { step: 0, skipped: false, activeTip: null, replayMode: true, replayDismissed: [] };
}

function isTipDismissed(p: TutorialProgressState, s: GameState, id: ContextualTipId): boolean {
  return p.replayMode ? p.replayDismissed.includes(id) : s.tutorial.dismissedTips.includes(id);
}

function advanceIntroStep(
  step: number,
  state: GameState,
  events: readonly DomainEvent[],
  replay: boolean,
): number {
  if (step === 0) {
    const ready =
      events.some((e) => e.type === "HunkStreamed") ||
      state.editor.hunks.some((h) => h.status === "pending" || h.status === "reviewing");
    return ready ? 1 : 0;
  }
  if (step === 1) {
    const acted =
      events.some(
        (e) =>
          e.type === "HunkAccepted" || e.type === "BugCaught" || e.type === "ReviewCompletedClean",
      ) ||
      (!replay && (state.stats.hunksAccepted >= 1 || state.stats.hunksReviewed >= 1));
    return acted ? 2 : 1;
  }
  if (step === 2) {
    const shipped =
      events.some((e) => e.type === "TicketShipped") ||
      (!replay && state.stats.ticketsShipped >= 1);
    return shipped ? 3 : 2;
  }
  if (step === 3) {
    const bought =
      events.some((e) => e.type === "UpgradePurchased") || (!replay && hasAnyUpgradeOwned(state));
    return bought ? INTRO_STEP_COUNT : 3;
  }
  return step;
}

/** Advances intro steps and checks contextual unlock tip triggers against state + events. */
export function advanceTutorialProgress(
  progress: TutorialProgressState,
  state: GameState,
  events: readonly DomainEvent[] = [],
): TutorialProgressState {
  if (progress.skipped) return progress;
  const step =
    progress.step < INTRO_STEP_COUNT
      ? advanceIntroStep(progress.step, state, events, progress.replayMode)
      : progress.step;
  let activeTip = progress.activeTip;
  if (activeTip !== null && isTipDismissed(progress, state, activeTip)) activeTip = null;
  if (step >= INTRO_STEP_COUNT && activeTip === null) {
    activeTip =
      CONTEXTUAL_TIPS.find((t) => !isTipDismissed(progress, state, t.id) && t.isTriggered(state))
        ?.id ?? null;
  }
  return step === progress.step && activeTip === progress.activeTip
    ? progress
    : { ...progress, step, activeTip };
}

/** Handles clicking "Got it" on the current step or contextual tip. */
export function dismissCurrentTutorial(progress: TutorialProgressState): {
  readonly next: TutorialProgressState;
  readonly dismissedTipId: ContextualTipId | null;
} {
  if (progress.activeTip !== null) {
    const id = progress.activeTip;
    const replayDismissed = progress.replayDismissed.includes(id)
      ? progress.replayDismissed
      : [...progress.replayDismissed, id];
    return { next: { ...progress, activeTip: null, replayDismissed }, dismissedTipId: id };
  }
  if (progress.step < INTRO_STEP_COUNT) {
    return {
      next: { ...progress, step: Math.min(INTRO_STEP_COUNT, progress.step + 1) },
      dismissedTipId: null,
    };
  }
  return { next: progress, dismissedTipId: null };
}

/** Skips all remaining intro steps and contextual tips. */
export function skipAllTutorial(progress: TutorialProgressState): TutorialProgressState {
  return { ...progress, skipped: true, activeTip: null };
}

/** Computes the active coachmark bubble to display, or null when nothing should show. */
export function selectTutorialPrompt(
  progress: TutorialProgressState,
  state: GameState,
): TutorialPromptView | null {
  if (progress.skipped || state.events.activeEvent?.kind === "incident" || state.boss !== null) {
    return null;
  }
  if (progress.step < INTRO_STEP_COUNT) {
    const waitUpgrade =
      progress.step === 3 && !getUpgradeListForCategory(state, "tools").some((e) => e.affordable);
    const entry = waitUpgrade ? undefined : INTRO_STEPS[progress.step];
    if (!entry) return null;
    const [target, preferredSide, message] = entry;
    return {
      key: `intro:${String(progress.step)}`,
      kind: "intro",
      tipId: null,
      stepIndex: progress.step,
      target,
      preferredSide,
      message,
      showGotIt: false,
    };
  }
  const def = progress.activeTip !== null ? TIP_BY_ID.get(progress.activeTip) : undefined;
  return def
    ? {
        key: `tip:${def.id}`,
        kind: "tip",
        tipId: def.id,
        stepIndex: null,
        message: def.message,
        target: def.target,
        preferredSide: def.preferredSide,
        showGotIt: true,
      }
    : null;
}
