import { BUG_TYPES } from "../content/bugs";
import { getTeachRuleForBug, PRIYA_CAUGHT_YOUR_BUG_COPY } from "../content/v9/teach-rules";
import type { BugType, CodeLine, EditorHunk } from "../domain-types";
import type { DomainEvent } from "../events";
import type { GameState } from "../state";
import type { TeachOfferState, TeachState } from "../state-v9";
import { reject } from "../step-result";
import type { StepResult } from "../step-result";
import { addXp } from "../units";

/** Priya trust threshold unlocking "Priya skips boilerplate review". */
export const PRIYA_SKIP_BOILERPLATE_TRUST =
  PRIYA_CAUGHT_YOUR_BUG_COPY.skipBoilerplateTrustThreshold;

const TRUST_DELTA_PLAYER_CATCH = 2;

/** Returns the Teach-the-Bot catch threshold (3 mechanical / 5 semantic) for a bug type. */
export function teachThresholdForBugType(bugType: BugType): number {
  return BUG_TYPES[bugType].teachThreshold;
}

/** Returns the deterministic lint rule ID for a bug type from V9 Teach-the-Bot content. */
export function teachRuleIdForBugType(bugType: BugType): string {
  return getTeachRuleForBug(bugType).id;
}

function clampTrust(value: number): number {
  return Math.max(0, Math.min(PRIYA_CAUGHT_YOUR_BUG_COPY.maxTrust, Math.round(value)));
}

function applyPriyaTrustDelta(
  state: GameState,
  delta: number,
  incrementPriyaCaught: boolean,
): StepResult {
  const prev = state.v9.teach;
  const priyaTrust = clampTrust(prev.priyaTrust + delta);
  const priyaCaughtCount = prev.priyaCaughtCount + (incrementPriyaCaught ? 1 : 0);
  const priyaSkipsBoilerplate =
    prev.priyaSkipsBoilerplate || priyaTrust >= PRIYA_SKIP_BOILERPLATE_TRUST;
  if (
    priyaTrust === prev.priyaTrust &&
    priyaCaughtCount === prev.priyaCaughtCount &&
    priyaSkipsBoilerplate === prev.priyaSkipsBoilerplate
  ) {
    return { state, events: [] };
  }
  const next: GameState = {
    ...state,
    v9: {
      ...state.v9,
      teach: { ...prev, priyaTrust, priyaCaughtCount, priyaSkipsBoilerplate },
    },
  };
  return {
    state: next,
    events: [
      {
        type: "PriyaTrustChanged",
        priyaTrust,
        priyaCaughtCount,
        skipsBoilerplate: priyaSkipsBoilerplate,
      },
    ],
  };
}

function isBugEligibleForOffer(teach: TeachState, bugType: BugType): boolean {
  if (teach.unlockedBugTypes.includes(bugType)) return false;
  if (teach.pendingOffer?.bugType === bugType) return false;
  if (teach.queuedOffers.includes(bugType)) return false;
  return (teach.catchesByBugType[bugType] ?? 0) >= teachThresholdForBugType(bugType);
}

/** Records a player bug catch, updates Priya trust, and queues a Teach-the-Bot offer at threshold. */
export function recordBugCatchForTeach(state: GameState, bugType: BugType): StepResult {
  const prev = state.v9.teach;
  const nextCount = (prev.catchesByBugType[bugType] ?? 0) + 1;
  const catchesByBugType = { ...prev.catchesByBugType, [bugType]: nextCount };
  const baseTeach: TeachState = { ...prev, catchesByBugType };
  const events: DomainEvent[] = [];

  let updatedTeach = baseTeach;
  if (isBugEligibleForOffer(baseTeach, bugType)) {
    const ruleId = teachRuleIdForBugType(bugType);
    if (baseTeach.pendingOffer === null) {
      const offer: TeachOfferState = {
        ruleId,
        bugType,
        offeredAtSec: state.clock.elapsedSec,
      };
      updatedTeach = { ...baseTeach, pendingOffer: offer };
      events.push({ type: "TeachOfferQueued", ruleId, bugType });
    } else {
      updatedTeach = { ...baseTeach, queuedOffers: [...baseTeach.queuedOffers, bugType] };
    }
  }

  const withTeach: GameState = { ...state, v9: { ...state.v9, teach: updatedTeach } };
  const trustRes = applyPriyaTrustDelta(withTeach, TRUST_DELTA_PLAYER_CATCH, false);
  return { state: trustRes.state, events: [...events, ...trustRes.events] };
}

function promoteQueuedOffer(
  teach: TeachState,
  elapsedSec: GameState["clock"]["elapsedSec"],
): { readonly teach: TeachState; readonly events: readonly DomainEvent[] } {
  const nextBug = teach.queuedOffers[0];
  if (nextBug === undefined) return { teach, events: [] };
  const remaining = teach.queuedOffers.slice(1);
  if (teach.unlockedBugTypes.includes(nextBug)) {
    return promoteQueuedOffer({ ...teach, queuedOffers: remaining }, elapsedSec);
  }
  const ruleId = teachRuleIdForBugType(nextBug);
  return {
    teach: {
      ...teach,
      pendingOffer: { ruleId, bugType: nextBug, offeredAtSec: elapsedSec },
      queuedOffers: remaining,
    },
    events: [{ type: "TeachOfferQueued", ruleId, bugType: nextBug }],
  };
}

/** Accepts or declines the active Priya DM Teach-the-Bot offer, unlocking the lint rule on accept. */
export function respondTeachOffer(state: GameState, accept: boolean): StepResult {
  const offer = state.v9.teach.pendingOffer;
  if (offer === null) return reject(state, "RespondTeachOffer", "not_found");

  const events: DomainEvent[] = [];
  const prev = state.v9.teach;
  let cleared: TeachState = { ...prev, pendingOffer: null };

  if (accept) {
    const unlockedRuleIds = prev.unlockedRuleIds.includes(offer.ruleId)
      ? prev.unlockedRuleIds
      : [...prev.unlockedRuleIds, offer.ruleId];
    const unlockedBugTypes = prev.unlockedBugTypes.includes(offer.bugType)
      ? prev.unlockedBugTypes
      : [...prev.unlockedBugTypes, offer.bugType];
    cleared = { ...cleared, unlockedRuleIds, unlockedBugTypes };
    events.push({ type: "TeachRuleUnlocked", ruleId: offer.ruleId, bugType: offer.bugType });
  }

  const promoted = promoteQueuedOffer(cleared, state.clock.elapsedSec);
  const nextState: GameState = { ...state, v9: { ...state.v9, teach: promoted.teach } };
  events.push(...promoted.events);

  if (!accept) return { state: nextState, events };
  const trustRes = applyPriyaTrustDelta(
    nextState,
    PRIYA_CAUGHT_YOUR_BUG_COPY.trustDeltaOnTeachRule,
    false,
  );
  return { state: trustRes.state, events: [...events, ...trustRes.events] };
}

function fixBugLine(lines: readonly CodeLine[], lineIndex: number): readonly CodeLine[] {
  return lines.map((line, idx) => {
    if (idx !== lineIndex) return line;
    return {
      lineNumber: line.lineNumber,
      kind: line.fixedKind ?? line.kind,
      text: line.fixedText ?? line.text,
    };
  });
}

function applyLintAutoFixReward(
  state: GameState,
  xpAmount: GameState["currencies"]["xp"],
): GameState {
  return {
    ...state,
    currencies: { ...state.currencies, xp: addXp(state.currencies.xp, xpAmount) },
    stats: { ...state.stats, lifetimeXp: addXp(state.stats.lifetimeXp, xpAmount) },
    v9: {
      ...state.v9,
      teach: { ...state.v9.teach, autoFixedCount: state.v9.teach.autoFixedCount + 1 },
    },
  };
}

/**
 * Intercepts a newly rendered hunk when an unlocked Teach-the-Bot lint rule matches its bug.
 * Auto-fixes the line before it reaches the player, stamps `autoFixedByRule`, and awards small XP.
 */
export function tryLintAutoFixHunk(
  state: GameState,
  hunk: EditorHunk,
): {
  readonly state: GameState;
  readonly hunk: EditorHunk;
  readonly events: readonly DomainEvent[];
} {
  const bug = hunk.bug;
  if (bug === null || !state.v9.teach.unlockedBugTypes.includes(bug.bugType)) {
    return { state, hunk, events: [] };
  }
  const rule = getTeachRuleForBug(bug.bugType);
  const fixedHunk: EditorHunk = {
    ...hunk,
    lines: fixBugLine(hunk.lines, bug.lineIndex),
    bug: null,
    autoScannedBugFixed: true,
    autoFixedByRule: rule.id,
  };
  return {
    state: applyLintAutoFixReward(state, rule.autoFixXp),
    hunk: fixedHunk,
    events: [
      {
        type: "LintAutoFixedHunk",
        hunkId: hunk.id,
        ruleId: rule.id,
        bugType: bug.bugType,
        xpEarned: rule.autoFixXp,
      },
    ],
  };
}

/** Updates Priya caught-bug counter and trust when Priya bounces a PR with a bug. */
export function recordPriyaCaughtBug(state: GameState): StepResult {
  return applyPriyaTrustDelta(state, PRIYA_CAUGHT_YOUR_BUG_COPY.trustDeltaOnCatch, true);
}

/** Raises Priya trust on clean ticket ships, unlocking boilerplate skip at high trust. */
export function recordCleanShipForPriya(state: GameState): StepResult {
  return applyPriyaTrustDelta(state, PRIYA_CAUGHT_YOUR_BUG_COPY.trustDeltaOnCleanPr, false);
}
