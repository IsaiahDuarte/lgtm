import { ALL_SQUAWK_LINES } from "../content/catalog";
import type { V1SquawkLineDef, V1SquawkTrigger } from "../content/catalog";
import { CORE_TUNING } from "../content/events";
import type { DomainEvent } from "../events";
import { effectiveCalmBannerCooldownSec, effectiveReviewXp, effectiveTokenCap } from "../formulas";
import { drawFrom } from "../rng";
import type {
  SquawkBanner,
  SquawkChannelId,
  SquawkChannelState,
  SquawkDmDecision,
  SquawkMessage,
  SquawkTemplateVars,
} from "../squawk-types";
import type { GameState } from "../state";
import { allocateEntityId, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addTokensClamped, addXp, ratio, tokens } from "../units";
import { matchesTriggerExact, matchesTriggerFallback } from "./match-trigger";

function findMatchingCandidates(
  lines: readonly V1SquawkLineDef[],
  trigger: V1SquawkTrigger,
): readonly V1SquawkLineDef[] {
  const exact = lines.filter((line) => matchesTriggerExact(line.trigger, trigger));
  if (exact.length > 0) return exact;
  return lines.filter((line) => matchesTriggerFallback(line.trigger, trigger));
}

function selectMatchingLines(
  state: GameState,
  trigger: V1SquawkTrigger,
  allLines: readonly V1SquawkLineDef[],
): { readonly lines: readonly V1SquawkLineDef[]; readonly state: GameState } {
  const unfired = allLines.filter(
    (line) => line.beatId === undefined || !state.story.firedBeatIds.includes(line.beatId),
  );
  const currentActLines = unfired.filter((line) => line.act === state.clock.act);
  const inActMatches = findMatchingCandidates(currentActLines, trigger);
  const candidates =
    inActMatches.length > 0 ? inActMatches : findMatchingCandidates(unfired, trigger);
  if (candidates.length === 0) return { lines: [], state };

  const firstBeat = candidates.find((line) => line.beatId !== undefined)?.beatId;
  if (firstBeat !== undefined) {
    const beatLines = unfired
      .filter((line) => line.beatId === firstBeat)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const nextState: GameState = {
      ...state,
      story: { ...state.story, firedBeatIds: [...state.story.firedBeatIds, firstBeat] },
    };
    return { lines: beatLines, state: nextState };
  }
  if (candidates.length === 1) return { lines: candidates, state };

  const draw = drawFrom(state.rng, "squawk", (rng) => rng.nextInt(0, candidates.length - 1));
  const chosen = candidates[draw.value];
  return { lines: chosen !== undefined ? [chosen] : [], state: { ...state, rng: draw.rngState } };
}

function canShowBanner(state: GameState, line: V1SquawkLineDef): boolean {
  if (!line.isBannerWorthy) return false;
  if (line.priority === "urgent") return true;
  if (state.flow.activeRemainingSec > 0) return false;
  const lastAt = state.squawk.lastCalmBannerAtSec;
  if (lastAt === null) return true;
  return state.clock.elapsedSec - lastAt >= effectiveCalmBannerCooldownSec(state);
}

function maybeAttachBanner(
  state: GameState,
  line: V1SquawkLineDef,
  messageId: string,
  vars: SquawkTemplateVars | undefined,
): StepResult {
  if (!canShowBanner(state, line)) return { state, events: [] };
  const bannerAlloc = allocateEntityId(state, "banner");
  const banner: SquawkBanner = {
    id: bannerAlloc.id,
    messageId,
    channelId: line.channelId,
    sender: line.sender,
    lineId: line.id,
    ...(vars !== undefined ? { vars } : {}),
    count: 1,
    createdAtSec: bannerAlloc.state.clock.elapsedSec,
    priority: line.priority,
  };
  const lastCalmBannerAtSec =
    line.priority === "normal"
      ? bannerAlloc.state.clock.elapsedSec
      : bannerAlloc.state.squawk.lastCalmBannerAtSec;
  return {
    state: {
      ...bannerAlloc.state,
      squawk: {
        ...bannerAlloc.state.squawk,
        activeBanners: [...bannerAlloc.state.squawk.activeBanners, banner],
        lastCalmBannerAtSec,
      },
    },
    events: [{ type: "SquawkBannerShown", bannerId: banner.id, channelId: line.channelId }],
  };
}

function maybeAttachDecision(
  state: GameState,
  line: V1SquawkLineDef,
  vars: SquawkTemplateVars | undefined,
): GameState {
  if (line.decision === undefined || state.squawk.pendingDmDecision !== null) return state;
  const dmAlloc = allocateEntityId(state, "dm");
  const decision: SquawkDmDecision = {
    id: dmAlloc.id,
    kind: line.decision.kind,
    sender: line.sender,
    lineId: line.id,
    ...(vars !== undefined ? { vars } : {}),
    acceptLabel: line.decision.acceptLabel,
    declineLabel: line.decision.declineLabel,
    createdAtSec: dmAlloc.state.clock.elapsedSec,
  };
  return { ...dmAlloc.state, squawk: { ...dmAlloc.state.squawk, pendingDmDecision: decision } };
}

function applyRosterEffects(state: GameState, line: V1SquawkLineDef): GameState {
  if (!("rosterEffects" in line) || line.rosterEffects.length === 0) return state;
  let roster = state.squawk.roster;
  for (const effect of line.rosterEffects) {
    roster = { ...roster, [effect.target]: effect.status };
  }
  return { ...state, squawk: { ...state.squawk, roster } };
}

function appendMessageToChannel(
  state: GameState,
  line: V1SquawkLineDef,
  message: SquawkMessage,
): GameState {
  const existing: SquawkChannelState = state.squawk.channels[line.channelId] ?? {
    unreadCount: 0,
    mentionCount: 0,
    messages: [],
  };
  const isMention = line.priority === "urgent" || line.channelId.startsWith("dm:");
  const updatedChannel: SquawkChannelState = {
    unreadCount: existing.unreadCount + 1,
    mentionCount: existing.mentionCount + (isMention ? 1 : 0),
    messages: [...existing.messages, message].slice(-CORE_TUNING.squawk.maxChannelMessages),
  };
  return {
    ...state,
    squawk: {
      ...state.squawk,
      channels: { ...state.squawk.channels, [line.channelId]: updatedChannel },
    },
  };
}

function appendLineToState(
  state: GameState,
  line: V1SquawkLineDef,
  vars: SquawkTemplateVars | undefined,
): StepResult {
  const msgAlloc = allocateEntityId(state, "msg");
  const message: SquawkMessage = {
    id: msgAlloc.id,
    sender: line.sender,
    lineId: line.id,
    ...(vars !== undefined ? { vars } : {}),
    createdAtSec: msgAlloc.state.clock.elapsedSec,
    reactions: line.reactions ?? {},
  };
  const withMsg = appendMessageToChannel(msgAlloc.state, line, message);
  const withRoster = applyRosterEffects(withMsg, line);
  const bannerRes = maybeAttachBanner(withRoster, line, message.id, vars);
  const finalState = maybeAttachDecision(bannerRes.state, line, vars);
  return {
    state: finalState,
    events: [
      { type: "SquawkMessagePosted", channelId: line.channelId, messageId: message.id },
      ...bannerRes.events,
    ],
  };
}

/** Emits state-driven Squawk messages, roster effects, and optional push banners for a trigger. */
export function triggerSquawk(
  state: GameState,
  trigger: V1SquawkTrigger,
  vars?: SquawkTemplateVars,
  catalogLines: readonly V1SquawkLineDef[] = ALL_SQUAWK_LINES,
): StepResult {
  const picked = selectMatchingLines(state, trigger, catalogLines);
  if (picked.lines.length === 0) return { state: picked.state, events: [] };
  let current = picked.state;
  const events: DomainEvent[] = [];
  for (const line of picked.lines) {
    const stepRes = appendLineToState(current, line, vars);
    current = stepRes.state;
    events.push(...stepRes.events);
  }
  return { state: current, events };
}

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
