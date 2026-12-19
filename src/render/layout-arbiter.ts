/**
 * Pure Mobile Vertical Budget & Layout Arbiter (`layoutArbiter`): resolves which surface owns
 * the single Context Zone (`Takeover > DM Decision > Surge > Jackpot > Thinking`), the single
 * Event Zone above the Dock (`DM Decision > Golden Pin > Notice`), and the merged Status Row
 * (`Ops Strip > Squawk Ticker`) so phone viewports keep a generous editor floor (>= 45%) without
 * stacking redundant chrome bands. Guarded `data-*` attribute writes ensure zero idle DOM churn.
 */
import { selectSurgeView } from "../core/selectors/v6-selectors";
import type { GameState } from "../core/state";
import { buildDockOffer } from "./dock-offer";
import { writeAttr } from "./dom";
import { isOpsStripVisible } from "./ops-strip-model";

export type ContextZoneOwner = "takeover" | "dm" | "surge" | "jackpot" | "thinking" | "none";
export type EventZoneOwner = "dm" | "golden" | "notice" | "none";
export type StatusRowOwner = "ops" | "ticker" | "none";

export interface LayoutArbiterSignals {
  readonly isTakeoverActive: boolean;
  readonly isJackpotActive: boolean;
  readonly hasNotice: boolean;
  readonly isSurgeSummaryActive?: boolean;
  readonly hasTicker?: boolean;
}

export interface LayoutBudgetDecision {
  readonly contextOwner: ContextZoneOwner;
  readonly eventOwner: EventZoneOwner;
  readonly statusOwner: StatusRowOwner;
  readonly isGoldenActive: boolean;
  readonly suppressInformationalToasts: boolean;
  readonly hideOfferOnPhone: boolean;
}

function resolveContextOwner(
  state: GameState,
  signals: LayoutArbiterSignals,
  hasDm: boolean,
  hasSurge: boolean,
): ContextZoneOwner {
  if (signals.isTakeoverActive) return "takeover";
  if (hasDm) return "dm";
  if (hasSurge) return "surge";
  if (signals.isJackpotActive) return "jackpot";
  if (state.thinkingBubbleText !== null && state.thinkingBubbleText.length > 0) return "thinking";
  return "none";
}

function resolveEventOwner(
  signals: LayoutArbiterSignals,
  hasDm: boolean,
  hasGolden: boolean,
  hasSurge: boolean,
): EventZoneOwner {
  if (signals.isTakeoverActive) return "none";
  if (hasDm) return "dm";
  if (hasGolden) return "golden";
  if (hasSurge) return "none";
  return signals.hasNotice ? "notice" : "none";
}

function resolveStatusOwner(state: GameState, signals: LayoutArbiterSignals): StatusRowOwner {
  if (isOpsStripVisible(state)) return "ops";
  return signals.hasTicker === true ? "ticker" : "none";
}

/** Pure arbiter computing zone ownership and phone-budget suppression flags for the current frame. */
export function layoutArbiter(
  state: GameState,
  signals: LayoutArbiterSignals,
): LayoutBudgetDecision {
  const hasDm = state.squawk.pendingDmDecision !== null;
  const hasGolden = state.events.activeEvent?.kind === "golden_prompt";
  const hasSurge = selectSurgeView(state) !== null || signals.isSurgeSummaryActive === true;
  const hasWarning = state.events.pendingWarning !== null;
  const hasOffer = buildDockOffer(state) !== null;
  const contextOwner = resolveContextOwner(state, signals, hasDm, hasSurge);
  const eventOwner = resolveEventOwner(signals, hasDm, hasGolden, hasSurge);
  const statusOwner = resolveStatusOwner(state, signals);
  const suppressInformationalToasts =
    signals.isTakeoverActive ||
    hasGolden ||
    hasDm ||
    hasSurge ||
    signals.isJackpotActive ||
    hasOffer;
  const hideOfferOnPhone = signals.isTakeoverActive || hasDm || hasGolden || hasSurge || hasWarning;
  return {
    contextOwner,
    eventOwner,
    statusOwner,
    isGoldenActive: hasGolden,
    suppressInformationalToasts,
    hideOfferOnPhone,
  };
}

/** Applies the arbiter decision to `.app` and `.layout` via guarded `data-*` writes only. */
export function applyLayoutBudget(
  appEl: HTMLElement,
  layoutEl: HTMLElement,
  decision: LayoutBudgetDecision,
): void {
  writeAttr(appEl, "data-context-owner", decision.contextOwner);
  writeAttr(appEl, "data-event-owner", decision.eventOwner);
  writeAttr(appEl, "data-status-owner", decision.statusOwner);
  writeAttr(appEl, "data-suppress-info", decision.suppressInformationalToasts ? "true" : null);
  writeAttr(appEl, "data-offer-hidden", decision.hideOfferOnPhone ? "true" : null);
  writeAttr(layoutEl, "data-golden-active", decision.isGoldenActive ? "true" : null);
}
