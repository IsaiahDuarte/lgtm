import type { V6StickerId } from "../content/v6/stickers";
import type { DomainEvent } from "../events";
import { effectiveComboMultiplier } from "../formulas";
import type { GameState } from "../state";
import type { StepResult } from "../step-result";

const COMBO_MAX_MULT = 5.0;
const TEN_X_CRITS_REQUIRED = 10;
const NECROMANCER_REQUIRED = 5;
const THINKING_TAPS_REQUIRED = 10;
const VIBE_WIN_STREAK_REQUIRED = 3;
const APOLOGY_TOUR_MIN = 14;

type StickerCheck = (prev: GameState, next: GameState, events: readonly DomainEvent[]) => boolean;

const STICKER_CHECKS: Readonly<Record<V6StickerId, StickerCheck>> = {
  "merged-on-friday": (_p, n) => n.stats.fridayDeploysShipped >= 1,
  "ten-k-line-pr": (_p, n) => n.stats.thePrOpened || n.boss?.minigameKind === "the_pr_finale",
  "survived-rm-rf": (_p, n) => n.stats.rmRfSurvived >= 1,
  "works-on-my-machine": (_p, n) => n.v6.stats.vibeWarns >= 1,
  "ten-x-engineer": (_p, n) => n.v6.stats.crits >= TEN_X_CRITS_REQUIRED,
  "test-necromancer": (_p, n) => n.v6.quirks.necromancerCount >= NECROMANCER_REQUIRED,
  "one-shotted": (_p, n) => n.v6.stats.oneShots >= 1,
  "merge-lord": (_p, n, evs) =>
    n.v6.quirks.mergeLordRemainingSec > 0 || evs.some((ev) => ev.type === "MergeLordActivated"),
  "rewrote-in-rust": (_p, n) => n.v6.stats.rewrites >= 1,
  "front-page": (p, _n, evs) =>
    p.v6.surge.active?.kind === "front_page" &&
    p.v6.surge.active.autoscaleLevel === 3 &&
    evs.some((ev) => ev.type === "SurgeEnded" && ev.kind === "front_page"),
  "combo-max": (_p, n) => effectiveComboMultiplier(n) >= COMBO_MAX_MULT,
  "jackpot-ten": (_p, n) => n.v6.stats.bestJackpot >= 10,
  thinking: (_p, n) => n.v6.quirks.bubblesTapped >= THINKING_TAPS_REQUIRED,
  "ship-it-blind": (_p, n) => n.v6.vibe.winStreak >= VIBE_WIN_STREAK_REQUIRED,
  "hands-off": (_p, n, evs) =>
    n.v6.autopilot.lastOutcome === "brilliant" ||
    evs.some((ev) => ev.type === "AutopilotEnded" && ev.outcome === "brilliant"),
  "apology-tour": () => false,
};

function isStickerEarned(
  id: V6StickerId,
  prev: GameState,
  next: GameState,
  events: readonly DomainEvent[],
): boolean {
  return STICKER_CHECKS[id](prev, next, events);
}

const ALL_STICKER_IDS: readonly V6StickerId[] = [
  "merged-on-friday",
  "ten-k-line-pr",
  "survived-rm-rf",
  "works-on-my-machine",
  "ten-x-engineer",
  "test-necromancer",
  "one-shotted",
  "merge-lord",
  "rewrote-in-rust",
  "front-page",
  "combo-max",
  "jackpot-ten",
  "thinking",
  "ship-it-blind",
  "hands-off",
  "apology-tour",
];

/** Grants a single sticker idempotently, appending StickerDropped if newly earned. */
export function grantSticker(state: GameState, stickerId: V6StickerId): StepResult {
  if (state.v6.stickers.owned.includes(stickerId)) return { state, events: [] };
  return {
    state: {
      ...state,
      v6: {
        ...state.v6,
        stickers: {
          owned: [...state.v6.stickers.owned, stickerId],
          unseen: [...state.v6.stickers.unseen, stickerId],
        },
      },
    },
    events: [{ type: "StickerDropped", stickerId }],
  };
}

/** Checks deterministic drop conditions for all 16 V6 laptop stickers after a step. */
export function evaluateStickerDrops(
  prev: GameState,
  next: GameState,
  events: readonly DomainEvent[],
): StepResult {
  let current = next;
  const dropped: DomainEvent[] = [];
  for (const id of ALL_STICKER_IDS) {
    if (current.v6.stickers.owned.includes(id)) continue;
    if (!isStickerEarned(id, prev, current, events)) continue;
    const res = grantSticker(current, id);
    current = res.state;
    dropped.push(...res.events);
  }
  return { state: current, events: dropped };
}

/** Grants the `apology-tour` sticker when an offline agent report includes >= 14 apologies. */
export function maybeGrantOfflineApologySticker(state: GameState, apologies: number): StepResult {
  if (apologies < APOLOGY_TOUR_MIN) return { state, events: [] };
  return grantSticker(state, "apology-tour");
}

/** Marks all currently unseen laptop stickers as seen when the player opens the Career shelf. */
export function markStickersSeen(state: GameState): StepResult {
  if (state.v6.stickers.unseen.length === 0) return { state, events: [] };
  return {
    state: {
      ...state,
      v6: {
        ...state.v6,
        stickers: { ...state.v6.stickers, unseen: [] },
      },
    },
    events: [],
  };
}
