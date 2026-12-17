/**
 * Pure model of the single-spot Clicker Dock: ONE primary action (Prompt Code / LGTM / Commit &
 * Open PR #N / Merge PR #N / …) that Space always presses, the 1-step `AI Review` secondary beside
 * LGTM, and an optional calm offer (promotion, boss). DOM-free so it runs in Vitest (node).
 */
import type { Command } from "../core/commands";
import { getActBoss } from "../core/content/act23/bosses-endings";
import { ALL_UPGRADES } from "../core/content/catalog";
import { CORE_TUNING } from "../core/content/events";
import type { EditorHunk, PullRequest } from "../core/domain-types";
import { getDerivedStats } from "../core/selectors/selectors";
import type { GameState } from "../core/state";
import type { DockSecondary, ScanSnapshot } from "./dock-review";
import { buildReviewSecondary, lgtmSub } from "./dock-review";
import { findActiveHunk, findTicket, shouldOfferCommit } from "./hunk-meta";
import {
  availableBossId,
  canPromoteToAct2,
  changeOf,
  changeProgress,
  formatPrReadySub,
  isTicketFullyPrompted,
} from "./objective-model";
import { formatShortDuration, pickActionPrId, prNumberOf } from "./pipeline-model";
import { canOpenPullRequest } from "./pipeline-status-model";

/** What pressing the primary does: prompt (hold repeats), run commands in order, or nothing yet. */
export type DockIntent =
  | { readonly kind: "prompt" }
  | {
      readonly kind: "commands";
      readonly commands: readonly Command[];
      /** After the commands land, also open the PR if the ticket is now fully committed. */
      readonly thenOpenPr: boolean;
    }
  | { readonly kind: "wait" };

export type DockFocus =
  | "prompt"
  | "streaming"
  | "lgtm"
  | "reviewing"
  | "commit"
  | "open-pr"
  | "advance-pr"
  | "fix-pr"
  | "limited"
  | "shipping"
  | "done";

export interface DockPrimary {
  readonly focus: DockFocus;
  readonly label: string;
  readonly sub: string;
  /** Optional inline token badge beside the label (e.g. `-2 ◆`, `Free`). */
  readonly badge: string | null;
  /** Spoken name; always starts with the visible label so "LGTM" etc. stay findable by name. */
  readonly ariaLabel: string;
  readonly intent: DockIntent;
  /** 0..1 fill behind the label (streaming progress, token refill); null = no fill. */
  readonly progress: number | null;
}

export type { DockSecondary, ScanSnapshot } from "./dock-review";

export interface DockOffer {
  readonly label: string;
  readonly command: Command;
}

export interface DockModel {
  readonly primary: DockPrimary;
  readonly secondary: DockSecondary | null;
  readonly offer: DockOffer | null;
}

const WAIT: DockIntent = { kind: "wait" };

function run(commands: readonly Command[], thenOpenPr = false): DockIntent {
  return { kind: "commands", commands, thenOpenPr };
}

function primary(
  focus: DockFocus,
  label: string,
  sub: string,
  intent: DockIntent,
  progress: number | null = null,
  badge: string | null = null,
): DockPrimary {
  const ariaLabel = sub ? `${label}. ${sub}` : label;
  return { focus, label, sub, badge, ariaLabel, intent, progress };
}

/** Mirrors core's in-flight PR cap (1 + Merge Queue slots); a full pipeline rejects Open PR. */
export function hasPrRoom(state: GameState): boolean {
  let slots = CORE_TUNING.pipeline.initialMaxInFlightPrs;
  for (const def of ALL_UPGRADES) {
    if (def.effectKind !== "merge_queue_slots") continue;
    slots += (state.upgrades[def.category][def.id] ?? 0) * def.effectPerLevel;
  }
  return state.pipeline.pullRequests.length < Math.trunc(slots);
}

function activePrTag(state: GameState): string | null {
  const ticket = findTicket(state.sprint.activeTicketId);
  return ticket ? `PR #${String(ticket.number)}` : null;
}

function tokenBadge(count: number): string {
  return count <= 0 ? "Free" : `-${String(count)} ◆`;
}

function readyPrSub(state: GameState): string {
  return formatPrReadySub(
    state.sprint.hunksRequiredForTicket,
    getDerivedStats(state).activeTicketPreview,
  );
}

function commitPrimary(state: GameState): DockPrimary {
  const { hunksCommittedInTicket, hunksRequiredForTicket } = state.sprint;
  const done = hunksCommittedInTicket + state.editor.hunksAcceptedSinceLastCommit;
  const tag = activePrTag(state);
  if (done >= hunksRequiredForTicket && hasPrRoom(state)) {
    const label = tag ? `Commit & Open ${tag}` : "Commit & Open PR";
    return primary("commit", label, readyPrSub(state), run([{ type: "CommitHunks" }], true));
  }
  const label = `Commit (${String(done)}/${String(hunksRequiredForTicket)})`;
  const sub = tag ? `Save progress toward ${tag}` : "Save progress toward PR";
  return primary("commit", label, sub, run([{ type: "CommitHunks" }]));
}

function hunkPrimary(state: GameState, hunk: EditorHunk): DockPrimary {
  if (hunk.status === "reviewing") {
    const { nextAccept, required } = changeProgress(state);
    const sub = `Tap a buggy line, or approve ${changeOf(nextAccept, required)} (+XP)`;
    const cmd: Command = { type: "ReviewMarkClean", hunkId: hunk.id };
    return primary("reviewing", "Looks Clean", sub, run([cmd]));
  }
  return primary("lgtm", "LGTM", lgtmSub(state), run([{ type: "AcceptHunk", hunkId: hunk.id }]));
}

const MANUAL_COPY: Readonly<Record<PullRequest["stage"], { verb: string; sub: string }>> = {
  ci: { verb: "Run CI", sub: "Start the tests on your PR" },
  review: { verb: "Approve", sub: "Sign off so it can merge" },
  merge: { verb: "Merge", sub: "Ship to users (+users & $/min)" },
  deploy: { verb: "Deploy", sub: "Ship to users (+users & $/min)" },
};

function pipelinePrimary(state: GameState): DockPrimary | null {
  const prs = state.pipeline.pullRequests;
  const bounced = prs.find((pr) => pr.status === "bounced");
  const fixCost = CORE_TUNING.pipeline.bouncedPrFixTokenCost;
  if (bounced && state.currencies.tokens >= fixCost) {
    const n = prNumberOf(bounced);
    const flaky = bounced.bounce?.isFlaky === true;
    const badge = tokenBadge(fixCost);
    const sub = flaky ? `CI flaked · ${badge}` : `Patch caught bug · ${badge}`;
    const cmd: Command = { type: "FixBouncedPr", prId: bounced.id };
    return primary("fix-pr", `${flaky ? "Retry" : "Fix"} PR #${n}`, sub, run([cmd]), null, badge);
  }
  const id = pickActionPrId(prs);
  const pr = id === null ? undefined : prs.find((candidate) => candidate.id === id);
  if (pr) {
    const copy = MANUAL_COPY[pr.stage];
    const cmd: Command = { type: "ManualAdvancePr", prId: pr.id };
    return primary("advance-pr", `${copy.verb} PR #${prNumberOf(pr)}`, copy.sub, run([cmd]));
  }
  return bounced ? limitedPrimary(state, fixCost) : null;
}

function promptSub(state: GameState, cost: number): string {
  const { generated, required, remainingPrompts } = changeProgress(state);
  const tag = activePrTag(state);
  const counts = `${String(generated)}/${String(required)} (${String(remainingPrompts)} left)`;
  const costText = tokenBadge(cost);
  return tag ? `${tag} · ${counts} · ${costText}` : `${counts} · ${costText}`;
}

function streamingPrimary(state: GameState, canPrompt: boolean, cost: number): DockPrimary {
  const streaming = state.editor.hunks.find((hunk) => hunk.status === "streaming");
  const progress = streaming ? Math.min(1, Math.max(0, streaming.streamProgress)) : 0;
  if (canPrompt) {
    const sub = `Queue next · ${promptSub(state, cost)}`;
    return primary(
      "streaming",
      "Writing code…",
      sub,
      { kind: "prompt" },
      progress,
      tokenBadge(cost),
    );
  }
  const tag = activePrTag(state);
  const sub = tag ? `AI is typing ${tag}` : "The AI is typing your change";
  return primary("streaming", "Writing code…", sub, WAIT, progress);
}

function idlePrimary(state: GameState): DockPrimary {
  const pr = state.pipeline.pullRequests[0];
  if (pr)
    return primary(
      "shipping",
      `PR #${prNumberOf(pr)} shipping…`,
      "Tests & review run on their own",
      WAIT,
    );
  if (state.sprint.activeTicketId === null) {
    return primary("done", "All tickets shipped", "Check Squawk for what's next", WAIT);
  }
  return primary("shipping", "Every change written", "Approve the changes above", WAIT);
}

function limitedPrimary(state: GameState, cost: number): DockPrimary {
  const { tokens, tokenRefillPerSec } = state.currencies;
  const missing = Math.max(0, cost - tokens);
  const sub =
    tokenRefillPerSec > 0
      ? `Next prompt in ${formatShortDuration(missing / tokenRefillPerSec)}`
      : "Out of tokens";
  const progress = cost > 0 ? Math.min(1, Math.max(0, tokens / cost)) : 0;
  return primary("limited", "Refilling tokens…", sub, WAIT, progress);
}

function writePrimary(state: GameState): DockPrimary {
  const cost = getDerivedStats(state).promptTokenCost;
  const isFull = isTicketFullyPrompted(state);
  const canAfford = state.currencies.tokens >= cost;
  if (state.editor.hunks.some((hunk) => hunk.status === "streaming")) {
    return streamingPrimary(state, canAfford && !isFull, cost);
  }
  if (isFull) return idlePrimary(state);
  if (!canAfford) return limitedPrimary(state, cost);
  const sub = promptSub(state, cost);
  return primary("prompt", "Prompt Code", sub, { kind: "prompt" }, null, tokenBadge(cost));
}

function openPrPrimary(state: GameState): DockPrimary {
  if (hasPrRoom(state)) {
    const tag = activePrTag(state);
    const label = tag ? `Open ${tag}` : "Open PR";
    return primary("open-pr", label, readyPrSub(state), run([{ type: "OpenPullRequest" }]));
  }
  const blocker = pipelinePrimary(state);
  if (blocker) return blocker;
  const pr = state.pipeline.pullRequests[0];
  const label = pr ? `PR #${prNumberOf(pr)} shipping…` : "Pipeline full";
  return primary("shipping", label, "Open the next PR when it lands", WAIT);
}

/** The one action under the thumb: ship blockers, then judgement, then the PR, then prompting. */
export function buildDockPrimary(state: GameState): DockPrimary {
  if (canOpenPullRequest(state)) return openPrPrimary(state);
  if (shouldOfferCommit(state)) return commitPrimary(state);
  const active = findActiveHunk(state.editor.hunks);
  if (active) return hunkPrimary(state, active);
  return pipelinePrimary(state) ?? writePrimary(state);
}

const CALM_FOCUSES: ReadonlySet<DockFocus> = new Set([
  "prompt",
  "streaming",
  "limited",
  "shipping",
  "done",
]);

function buildOffer(state: GameState, focus: DockFocus): DockOffer | null {
  if (canPromoteToAct2(state)) {
    return { label: "Get promoted to Act 2", command: { type: "AdvanceToAct2" } };
  }
  const bossId = CALM_FOCUSES.has(focus) ? availableBossId(state) : null;
  const boss = bossId === null ? undefined : getActBoss(bossId);
  return bossId !== null && boss
    ? { label: `Start ${boss.name}`, command: { type: "StartBoss", bossId } }
    : null;
}

/** Full dock snapshot for the current state (plus the dock's running AI Review scan, if any). */
export function buildDockModel(state: GameState, scan: ScanSnapshot | null = null): DockModel {
  const main = buildDockPrimary(state);
  const secondary =
    main.focus === "lgtm" || main.focus === "reviewing"
      ? buildReviewSecondary(state, findActiveHunk(state.editor.hunks), scan)
      : null;
  return { primary: main, secondary, offer: buildOffer(state, main.focus) };
}
