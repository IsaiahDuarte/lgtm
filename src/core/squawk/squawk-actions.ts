import { startChallengeForDm } from "../events/challenges";
import { ALL_SQUAWK_CHANNEL_IDS } from "../squawk-types";
import type { SquawkChannelId, SquawkChannelState } from "../squawk-types";
import type { GameState } from "../state";
import { mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";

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

/** Resolves the active coworker DM decision with accept (launching timed challenge) or decline. */
export function answerDm(state: GameState, decisionId: string, accept: boolean): StepResult {
  const decision = state.squawk.pendingDmDecision;
  if (decision?.id !== decisionId) return reject(state, "SquawkAnswerDm", "not_found");
  const cleared: GameState = {
    ...state,
    squawk: { ...state.squawk, pendingDmDecision: null },
  };
  const baseEvents = [{ type: "SquawkDmAnswered" as const, decisionId, accepted: accept }];
  if (!accept) return { state: cleared, events: baseEvents };
  return mergeResult(baseEvents, startChallengeForDm(cleared, decision.kind));
}
