/**
 * Pure DomainEvent → feedback float: one short transient note that says what just happened (a
 * review step `Checked 2/5 lines`, bug caught & fixed, review clean, auto-scanned, a missed bug, a
 * bounced PR, a ship). DOM-free so it runs in Vitest (node).
 */
import type { BugType } from "../core/domain-types";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { bugTypeLabel } from "./hunk-meta";
import { compactDollars } from "./objective-model";
import { prNumber } from "./pipeline-model";

/** Visual tone of the feedback float (`data-tone`). */
export type StatusTone = "ok" | "warn" | "info" | "shipped";

/** One transient feedback note and how long it stays. */
export interface StatusNote {
  readonly text: string;
  readonly tone: StatusTone;
  readonly durationMs: number;
  /** Optional SVG sprite icon id overriding the default icon for `tone`. */
  readonly iconId?: string;
  /** Forces an `"info"` note (such as Priya catching a bug) to display in `.editor-float`. */
  readonly forceFloat?: boolean;
}

/** How long a review outcome stays in the strip. */
export const REVIEW_NOTE_MS = 2800;
/** A line-by-line review step note is brief: the next tap replaces it anyway. */
export const STEP_NOTE_MS = 1200;
/** How long a ship celebration stays in the strip. */
export const SHIP_NOTE_MS = 5000;

const SECONDS_PER_MINUTE = 60;
const COMPACT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

type EventMap = { readonly [E in DomainEvent as E["type"]]: E };

interface Ranked {
  readonly rank: number;
  readonly note: StatusNote;
}

function review(text: string, tone: StatusTone): StatusNote {
  return { text, tone, durationMs: REVIEW_NOTE_MS };
}

function xpText(xpEarned: number): string {
  return `+${String(Math.round(xpEarned))} XP`;
}

function caughtNote(source: "review" | "skim", bugType: BugType, xpEarned: number): StatusNote {
  const label = bugTypeLabel(bugType);
  const lead = source === "review" ? `Bug caught & fixed: ${label}` : `Scan fixed ${label}`;
  return review(`${lead} · ${xpText(xpEarned)}`, "ok");
}

function stepNote(event: EventMap["ReviewLineChecked"]): StatusNote {
  const noun = event.totalLines === 1 ? "line" : "lines";
  const progress = `${String(event.reviewedLines)}/${String(event.totalLines)}`;
  return { text: `Checked ${progress} ${noun}`, tone: "info", durationMs: STEP_NOTE_MS };
}

function bouncedNote(state: GameState, event: EventMap["PrBounced"]): StatusNote {
  const pr = state.pipeline.pullRequests.find((item) => item.id === event.prId);
  const n = prNumber(event.prId, pr?.ticketId);
  const why = event.isFlaky ? "flaky CI" : bugTypeLabel(event.bugType);
  return review(`PR #${n} bounced (${why}) — fix it below`, "warn");
}

function shippedNote(state: GameState, event: EventMap["TicketShipped"]): StatusNote {
  const n = prNumber(event.prId, event.ticketId);
  const users = COMPACT.format(Math.max(0, event.usersGained));
  const rate = compactDollars(state.product.dollarsPerSec * SECONDS_PER_MINUTE);
  const escaped = event.escapedBugCount;
  const bugs = escaped > 0 ? ` · ${String(escaped)} bug${escaped === 1 ? "" : "s"} slipped` : "";
  return {
    text: `Shipped PR #${n}! +${users} users · +${rate}/min${bugs}`,
    tone: "shipped",
    durationMs: SHIP_NOTE_MS,
  };
}

function batchSkimNote(event: EventMap["BatchSkimCompleted"]): StatusNote {
  const count = `${String(event.skimmedCount)} boilerplate`;
  const caught = event.bugsCaught > 0 ? ` · caught ${String(event.bugsCaught)}` : " · all clean";
  return review(`Skimmed ${count}${caught} · ${xpText(event.xpEarned)}`, "ok");
}

function priyaCaughtNote(): StatusNote {
  return {
    text: "Priya caught a bug · trust +1",
    tone: "info",
    durationMs: REVIEW_NOTE_MS,
    iconId: "bug",
    forceFloat: true,
  };
}

type RankTable = {
  readonly [K in keyof EventMap]?: (
    event: EventMap[K],
    state: GameState,
    allEvents: readonly DomainEvent[],
  ) => Ranked | null;
};

/** Feedback per event type; a higher rank wins within one frame (the player's own action first). */
const RANKS: RankTable = {
  BugCaught: (event) =>
    event.source === "queue"
      ? null
      : { rank: 6, note: caughtNote(event.source, event.bugType, event.xpEarned) },
  ReviewCompletedClean: (event) => ({
    rank: 6,
    note: review(`Code clean · ${xpText(event.xpEarned)}`, "ok"),
  }),
  BatchSkimCompleted: (event) => ({ rank: 5, note: batchSkimNote(event) }),
  HunkAccepted: (event) =>
    event.viaLgtm || !event.hadBug
      ? null
      : { rank: 5, note: review("Missed a bug — it may bounce in CI", "warn") },
  ReviewAutoScanned: (event) => ({
    rank: 5,
    note: review(
      event.caughtBug
        ? `Auto-scan fixed a bug · ${xpText(event.xpGained)}`
        : "Auto-scanned · looks clean",
      "ok",
    ),
  }),
  PriyaTrustChanged: (event, _state, allEvents) =>
    event.priyaCaughtCount > 0 &&
    allEvents.some((item) => item.type === "PrBounced" && !item.isFlaky)
      ? { rank: 4, note: priyaCaughtNote() }
      : null,
  ReviewLineChecked: (event) => ({ rank: 1, note: stepNote(event) }),
  PrBounced: (event, state) => ({ rank: 3, note: bouncedNote(state, event) }),
  TicketShipped: (event, state) => ({ rank: 2, note: shippedNote(state, event) }),
};

function rankTyped<K extends keyof EventMap>(
  type: K,
  event: EventMap[K],
  state: GameState,
  allEvents: readonly DomainEvent[],
): Ranked | null {
  const toRanked = RANKS[type];
  return toRanked ? toRanked(event, state, allEvents) : null;
}

/** The single most relevant status note for a frame's events (null when nothing is worth saying). */
export function statusNoteForEvents(
  events: readonly DomainEvent[],
  state: GameState,
): StatusNote | null {
  let best: Ranked | null = null;
  for (const event of events) {
    const ranked = rankTyped(event.type, event, state, events);
    if (ranked && (best === null || ranked.rank > best.rank)) best = ranked;
  }
  return best?.note ?? null;
}

/** Suppresses redundant floating notes already carried by `.hunk-head` (step count) or Jackpot. */
export function shouldFloatStatusNote(note: StatusNote, events: readonly DomainEvent[]): boolean {
  if (note.forceFloat === true) return true;
  if (note.tone === "info") return false;
  if (note.tone === "shipped" && events.some((event) => event.type === "ShipJackpot")) return false;
  return true;
}
