import { CORE_TUNING } from "../content/events";
import { effectiveReviewXp, effectiveTokenCap } from "../formulas";
import { ALL_SQUAWK_CHANNEL_IDS } from "../squawk-types";
import type { SquawkChannelId, SquawkChannelState, SquawkDmDecision } from "../squawk-types";
import type { GameState } from "../state";
import { reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addTokensClamped, addXp, ratio, tokens } from "../units";

/** Clears unread and mention badges on a Squawk channel. */
export function markChannelRead(state: GameState, channelId: SquawkChannelId): StepResult {
  const channel = state.squawk.channels[channelId];
  if (!channel || (channel.unreadCount === 0 && channel.mentionCount === 0)) {
    return { state, events: [] };
  }
  return {
    state: {
      ...state,
      squawk: {
        ...state.squawk,
        channels: {
          ...state.squawk.channels,
          [channelId]: { ...channel, unreadCount: 0, mentionCount: 0 },
        },
      },
    },
    events: [],
  };
}

/** Clears unread and mention badges across every Squawk channel. */
export function markAllChannelsRead(state: GameState): StepResult {
  let changed = false;
  const channels: Partial<Record<SquawkChannelId, SquawkChannelState>> = {
    ...state.squawk.channels,
  };
  for (const channelId of ALL_SQUAWK_CHANNEL_IDS) {
    const channel = channels[channelId];
    if (channel === undefined || (channel.unreadCount === 0 && channel.mentionCount === 0)) {
      continue;
    }
    channels[channelId] = { ...channel, unreadCount: 0, mentionCount: 0 };
    changed = true;
  }
  if (!changed) return { state, events: [] };
  return { state: { ...state, squawk: { ...state.squawk, channels } }, events: [] };
}

/** Dismisses an active Squawk push banner by ID. */
export function dismissBanner(state: GameState, bannerId: string): StepResult {
  const remaining = state.squawk.activeBanners.filter((banner) => banner.id !== bannerId);
  if (remaining.length === state.squawk.activeBanners.length) {
    return reject(state, "SquawkDismissBanner", "not_found");
  }
  return {
    state: { ...state, squawk: { ...state.squawk, activeBanners: remaining } },
    events: [],
  };
}

function applyAcceptedDmEffect(state: GameState, kind: SquawkDmDecision["kind"]): GameState {
  if (kind === "review_request") {
    return {
      ...state,
      currencies: {
        ...state.currencies,
        xp: addXp(state.currencies.xp, effectiveReviewXp(state, "eagle_eye")),
      },
    };
  }
  if (kind === "skip_tests") {
    const cap = effectiveTokenCap(state);
    const bonus = tokens(cap * CORE_TUNING.squawk.skipTestsTokenCapFraction);
    return {
      ...state,
      currencies: {
        ...state.currencies,
        tokens: addTokensClamped(state.currencies.tokens, bonus, cap),
      },
      prod: {
        ...state.prod,
        coverageDebt: ratio(state.prod.coverageDebt + CORE_TUNING.squawk.skipTestsCoverageDebt),
      },
    };
  }
  if (kind === "eod_demo") {
    return {
      ...state,
      currencies: {
        ...state.currencies,
        xp: addXp(state.currencies.xp, CORE_TUNING.review.ticketShipBaseXp),
      },
    };
  }
  return state;
}

/** Resolves the active coworker DM decision with accept or decline. */
export function answerDm(state: GameState, decisionId: string, accept: boolean): StepResult {
  const decision = state.squawk.pendingDmDecision;
  if (decision?.id !== decisionId) return reject(state, "SquawkAnswerDm", "not_found");
  const cleared: GameState = {
    ...state,
    squawk: { ...state.squawk, pendingDmDecision: null },
  };
  const next = accept ? applyAcceptedDmEffect(cleared, decision.kind) : cleared;
  return { state: next, events: [{ type: "SquawkDmAnswered", decisionId, accepted: accept }] };
}
