import { ALL_SQUAWK_LINES } from "../content/catalog";
import type { V1SquawkLineDef, V1SquawkTrigger } from "../content/catalog";
import { CORE_TUNING } from "../content/events";
import type { DomainEvent } from "../events";
import { drawFrom } from "../rng";
import type {
  CharacterId,
  SquawkBanner,
  SquawkChannelState,
  SquawkDmDecision,
  SquawkMessage,
  SquawkTemplateVars,
} from "../squawk-types";
import type { GameState } from "../state";
import { allocateEntityId } from "../step-result";
import type { StepResult } from "../step-result";
import { matchesTriggerExact, matchesTriggerFallback } from "./match-trigger";
import { hasPostedLineInRun, isOneShotLine, wasPostedWithinCooldown } from "./squawk-dedup";

function findMatchingCandidates(
  lines: readonly V1SquawkLineDef[],
  trigger: V1SquawkTrigger,
): readonly V1SquawkLineDef[] {
  const exact = lines.filter((line) => matchesTriggerExact(line.trigger, trigger));
  if (exact.length > 0) return exact;
  return lines.filter((line) => matchesTriggerFallback(line.trigger, trigger));
}

const MUTABLE_BOT_SENDERS: ReadonlySet<CharacterId> = new Set([
  "deploy-bot",
  "standup-bot",
  "quill-bot",
  "pagerbell",
]);

function isSenderAvailable(state: GameState, sender: CharacterId): boolean {
  const status = state.squawk.roster[sender];
  return status !== "ooo" && status !== "laid_off";
}

function isBotMutedByFocusFilter(state: GameState, line: V1SquawkLineDef): boolean {
  if (line.trigger.kind !== "ambient_banter") return false;
  if ((state.upgrades.tools["dnd_mode"] ?? 0) <= 0) return false;
  return MUTABLE_BOT_SENDERS.has(line.sender);
}

function recordRecentLineId(recent: readonly string[], lineId: string): readonly string[] {
  const deduped = recent.filter((id) => id !== lineId);
  return [...deduped, lineId].slice(-CORE_TUNING.squawk.recentLineHistorySize);
}

function selectFreshPool(
  active: readonly V1SquawkLineDef[],
  recentLineIds: readonly string[],
): readonly V1SquawkLineDef[] {
  const fresh = active.filter((line) => !recentLineIds.includes(line.id));
  if (fresh.length > 0) return fresh;
  if (active.length <= 1) return active;
  const activeIds = new Set(active.map((line) => line.id));
  let mostRecentId: string | undefined;
  for (let i = recentLineIds.length - 1; i >= 0; i -= 1) {
    const id = recentLineIds[i];
    if (id !== undefined && activeIds.has(id)) {
      mostRecentId = id;
      break;
    }
  }
  return mostRecentId === undefined ? active : active.filter((line) => line.id !== mostRecentId);
}

function pickFromPool(
  state: GameState,
  candidates: readonly V1SquawkLineDef[],
  trigger: V1SquawkTrigger,
  vars: SquawkTemplateVars | undefined,
  catalogLines: readonly V1SquawkLineDef[],
): { readonly lines: readonly V1SquawkLineDef[]; readonly state: GameState } {
  const active = candidates.filter(
    (line) => isSenderAvailable(state, line.sender) && !isBotMutedByFocusFilter(state, line),
  );
  if (active.length === 0) return { lines: [], state };
  const isInteractiveDm = trigger.kind === "dm_decision";
  const pool = selectFreshPool(active, state.squawk.recentLineIds);

  let chosen: V1SquawkLineDef | undefined;
  let nextRng = state.rng;
  if (pool.length === 1) {
    chosen = pool[0];
  } else {
    const draw = drawFrom(state.rng, "squawk", (rng) => rng.nextInt(0, pool.length - 1));
    chosen = pool[draw.value];
    nextRng = draw.rngState;
  }
  if (chosen === undefined) return { lines: [], state: { ...state, rng: nextRng } };
  const recentLineIds = recordRecentLineId(state.squawk.recentLineIds, chosen.id);
  const nextState: GameState = {
    ...state,
    rng: nextRng,
    squawk: { ...state.squawk, recentLineIds },
  };
  if (!isInteractiveDm && wasPostedWithinCooldown(state, chosen, vars, catalogLines)) {
    return { lines: [], state: nextState };
  }
  return {
    lines: [chosen],
    state: nextState,
  };
}

function selectMatchingLines(
  state: GameState,
  trigger: V1SquawkTrigger,
  vars: SquawkTemplateVars | undefined,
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
      .filter(
        (line) => line.beatId === firstBeat && !hasPostedLineInRun(state, line, vars, allLines),
      )
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const nextState: GameState = {
      ...state,
      story: { ...state.story, firedBeatIds: [...state.story.firedBeatIds, firstBeat] },
    };
    return { lines: beatLines, state: nextState };
  }
  return pickFromPool(state, candidates, trigger, vars, allLines);
}

function canShowUrgentBanner(line: V1SquawkLineDef): boolean {
  return line.isBannerWorthy && line.priority === "urgent";
}

function canShowCalmPeek(state: GameState, line: V1SquawkLineDef): boolean {
  if (line.priority !== "normal" || line.decision !== undefined) return false;
  if (MUTABLE_BOT_SENDERS.has(line.sender)) return false;
  const now = state.clock.elapsedSec;
  const lastAt = state.squawk.lastCalmBannerAtSec;
  return lastAt === null
    ? now >= CORE_TUNING.squawk.firstCalmBannerSec
    : now - lastAt >= CORE_TUNING.squawk.calmBannerCooldownSec;
}

function maybeAttachBanner(
  state: GameState,
  line: V1SquawkLineDef,
  messageId: string,
  vars: SquawkTemplateVars | undefined,
): StepResult {
  const isUrgent = canShowUrgentBanner(line);
  const isCalmPeek = !isUrgent && canShowCalmPeek(state, line);
  if (!isUrgent && !isCalmPeek) return { state, events: [] };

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
    priority: isUrgent ? "urgent" : "normal",
  };
  const existing = bannerAlloc.state.squawk.activeBanners;
  const nextBanners = isCalmPeek
    ? [...existing.filter((item) => item.priority !== "normal"), banner]
    : [...existing, banner];
  return {
    state: {
      ...bannerAlloc.state,
      squawk: {
        ...bannerAlloc.state.squawk,
        activeBanners: nextBanners,
        lastCalmBannerAtSec: isCalmPeek
          ? bannerAlloc.state.clock.elapsedSec
          : bannerAlloc.state.squawk.lastCalmBannerAtSec,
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
  const picked = selectMatchingLines(state, trigger, vars, catalogLines);
  if (picked.lines.length === 0) return { state: picked.state, events: [] };
  let current = picked.state;
  const events: DomainEvent[] = [];
  for (const line of picked.lines) {
    if (isOneShotLine(line) && hasPostedLineInRun(current, line, vars, catalogLines)) continue;
    const stepRes = appendLineToState(current, line, vars);
    current = stepRes.state;
    events.push(...stepRes.events);
  }
  return { state: current, events };
}
