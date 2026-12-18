/**
 * Pure model of the single-spot Clicker Dock: ONE primary action (Prompt / LGTM / Commit & Open
 * PR #N / Merge PR #N / …) that Space always presses, the single `Review` verb beside LGTM (R starts
 * a player review; the dock then offers `Looks clean`), a token fuel gauge inside the Prompt button,
 * and an optional calm offer (promotion, boss). DOM-free so it runs in Vitest (node).
 */
import type { Command } from "../core/commands";
import { getActBoss } from "../core/content/act23/bosses-endings";
import { ALL_UPGRADES } from "../core/content/catalog";
import { CORE_TUNING } from "../core/content/events";
import type { EditorHunk, PullRequest } from "../core/domain-types";
import { getDerivedStats } from "../core/selectors/selectors";
import type { GameState } from "../core/state";
import type { DockFuel } from "./dock-fuel";
import { buildFuel, fuelSpoken } from "./dock-fuel";
import type { DockSecondary } from "./dock-review";
import { buildReviewSecondary } from "./dock-review";
import { findActiveHunk, findTicket, shouldOfferCommit } from "./hunk-meta";
import {
  availableBossId,
  canPromoteToAct2,
  changeProgress,
  compactDollars,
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
  /** Short payoff chip inside the button (`+$2`, `+XP`), or null. */
  readonly reward: string | null;
  /** One calm line under the label (empty for verdicts: no stat soup). */
  readonly sub: string;
  /** Spoken name; always starts with the visible label so "LGTM" etc. stay findable by name. */
  readonly ariaLabel: string;
  readonly intent: DockIntent;
  /** 0..1 fill behind the label (streaming progress); null = no fill. */
  readonly progress: number | null;
  /** Token gauge for prompt-ish states; null elsewhere. */
  readonly fuel: DockFuel | null;
}

export interface DockOffer {
  readonly label: string;
  readonly command: Command;
}

export interface DockModel {
  readonly primary: DockPrimary;
  readonly secondary: DockSecondary | null;
  readonly offer: DockOffer | null;
  /** Short instruction while reviewing (`Tap the buggy line`), else null. */
  readonly hint: string | null;
}

const WAIT: DockIntent = { kind: "wait" };

function run(commands: readonly Command[], thenOpenPr = false): DockIntent {
  return { kind: "commands", commands, thenOpenPr };
}

interface PrimaryExtras {
  readonly progress?: number | null;
  readonly reward?: string | null;
  readonly fuel?: DockFuel | null;
}

function primary(
  focus: DockFocus,
  label: string,
  sub: string,
  intent: DockIntent,
  extras: PrimaryExtras = {},
): DockPrimary {
  const reward = extras.reward ?? null;
  const fuel = extras.fuel ?? null;
  const parts = [reward === null ? label : `${label} ${reward}`, sub, fuel ? fuelSpoken(fuel) : ""];
  const ariaLabel = parts.filter((part) => part !== "").join(". ");
  return { focus, label, reward, sub, ariaLabel, intent, progress: extras.progress ?? null, fuel };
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

function tokenCostText(count: number): string {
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
    const cmd: Command = { type: "ReviewMarkClean", hunkId: hunk.id };
    return primary("reviewing", "Looks clean", "", run([cmd]), { reward: "+XP" });
  }
  const bounty = `+${compactDollars(getDerivedStats(state).lgtmBountyDollars)}`;
  const cmd: Command = { type: "AcceptHunk", hunkId: hunk.id };
  return primary("lgtm", "LGTM", "", run([cmd]), { reward: bounty });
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
    const cost = tokenCostText(fixCost);
    const sub = flaky ? `CI flaked · ${cost}` : `Patch caught bug · ${cost}`;
    const cmd: Command = { type: "FixBouncedPr", prId: bounced.id };
    return primary("fix-pr", `${flaky ? "Retry" : "Fix"} PR #${n}`, sub, run([cmd]));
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

/** `1 change left` style hint for the Prompt button (the PR card shows the full progress). */
function promptSub(state: GameState): string {
  const { remainingPrompts } = changeProgress(state);
  return remainingPrompts === 1 ? "1 change left" : `${String(remainingPrompts)} changes left`;
}

function streamingPrimary(state: GameState, canPrompt: boolean): DockPrimary {
  const streaming = state.editor.hunks.find((hunk) => hunk.status === "streaming");
  const progress = streaming ? Math.min(1, Math.max(0, streaming.streamProgress)) : 0;
  const fuel = buildFuel(state);
  if (canPrompt) {
    return primary(
      "streaming",
      "Writing code…",
      "Tap to queue the next",
      { kind: "prompt" },
      {
        progress,
        fuel,
      },
    );
  }
  return primary("streaming", "Writing code…", "", WAIT, { progress, fuel });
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
  return primary("limited", "Refilling tokens…", sub, WAIT, { fuel: buildFuel(state) });
}

function writePrimary(state: GameState): DockPrimary {
  const cost = getDerivedStats(state).promptTokenCost;
  const isFull = isTicketFullyPrompted(state);
  const canAfford = state.currencies.tokens >= cost;
  if (state.editor.hunks.some((hunk) => hunk.status === "streaming")) {
    return streamingPrimary(state, canAfford && !isFull);
  }
  if (isFull) return idlePrimary(state);
  if (!canAfford) return limitedPrimary(state, cost);
  const fuel = buildFuel(state);
  return primary("prompt", "Prompt", promptSub(state), { kind: "prompt" }, { fuel });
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

/** Full dock snapshot for the current state. */
export function buildDockModel(state: GameState): DockModel {
  const main = buildDockPrimary(state);
  const active = findActiveHunk(state.editor.hunks);
  const secondary = main.focus === "lgtm" ? buildReviewSecondary(active) : null;
  const hint = main.focus === "reviewing" ? "Tap the buggy line" : null;
  return { primary: main, secondary, offer: buildOffer(state, main.focus), hint };
}
