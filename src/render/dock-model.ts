/**
 * Pure model of the single-spot Clicker Dock: ONE primary action (Prompt / LGTM / Looks clean /
 * Commit & Open PR / Merge PR / …) that Space always presses, the Review / Auto-scan secondary
 * beside it, and an optional calm offer (promotion, boss). DOM-free so it runs in Vitest (node).
 */
import type { Command } from "../core/commands";
import { getActBoss } from "../core/content/act23/bosses-endings";
import { ALL_UPGRADES } from "../core/content/catalog";
import { CORE_TUNING } from "../core/content/events";
import type { EditorHunk, PullRequest } from "../core/domain-types";
import { getDerivedStats } from "../core/selectors/selectors";
import type { GameState } from "../core/state";
import { findActiveHunk, modelDisplayName, plural, shouldOfferCommit } from "./hunk-meta";
import {
  availableBossId,
  canPromoteToAct2,
  compactDollars,
  hunkAcceptBounty,
  isTicketFullyPrompted,
} from "./objective-model";
import { formatShortDuration, pickActionPrId, prNumber } from "./pipeline-model";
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
  /** Spoken name; always starts with the visible label so "LGTM" etc. stay findable by name. */
  readonly ariaLabel: string;
  readonly intent: DockIntent;
  /** 0..1 fill behind the label (streaming progress, token refill); null = no fill. */
  readonly progress: number | null;
}

export interface DockSecondary {
  readonly kind: "review" | "skim";
  readonly hunkId: string;
  readonly label: string;
  readonly sub: string;
  readonly key: string;
}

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
): DockPrimary {
  return { focus, label, sub, ariaLabel: sub ? `${label}. ${sub}` : label, intent, progress };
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

function commitPrimary(state: GameState): DockPrimary {
  const { hunksCommittedInTicket, hunksRequiredForTicket } = state.sprint;
  const accepted = state.editor.hunksAcceptedSinceLastCommit;
  const done = hunksCommittedInTicket + accepted;
  if (done >= hunksRequiredForTicket && hasPrRoom(state)) {
    const sub = `${plural(accepted, "change")} · ship the ticket`;
    return primary("commit", "Commit & Open PR", sub, run([{ type: "CommitHunks" }], true));
  }
  const label = `Commit (${String(done)}/${String(hunksRequiredForTicket)})`;
  return primary(
    "commit",
    label,
    `Save ${plural(accepted, "change")}`,
    run([{ type: "CommitHunks" }]),
  );
}

function hunkPrimary(state: GameState, hunk: EditorHunk): DockPrimary {
  if (hunk.status === "reviewing") {
    const command: Command = { type: "ReviewMarkClean", hunkId: hunk.id };
    return primary(
      "reviewing",
      "Looks Clean",
      "Tap a buggy line above, or mark clean · +XP",
      run([command]),
    );
  }
  const bounty = compactDollars(hunkAcceptBounty(state));
  return primary(
    "lgtm",
    "LGTM",
    `+${bounty} · Ship fast`,
    run([{ type: "AcceptHunk", hunkId: hunk.id }]),
  );
}

const MANUAL_VERBS: Readonly<Record<PullRequest["stage"], string>> = {
  ci: "Run CI",
  review: "Approve",
  merge: "Merge",
  deploy: "Deploy",
};

function pipelinePrimary(state: GameState): DockPrimary | null {
  const prs = state.pipeline.pullRequests;
  const bounced = prs.find((pr) => pr.status === "bounced");
  const fixCost = CORE_TUNING.pipeline.bouncedPrFixTokenCost;
  if (bounced && state.currencies.tokens >= fixCost) {
    const n = prNumber(bounced.id);
    const flaky = bounced.bounce?.isFlaky === true;
    const sub = flaky
      ? `CI flaked · retry (${plural(fixCost, "token")})`
      : `Bug caught · patch (${plural(fixCost, "token")})`;
    const command: Command = { type: "FixBouncedPr", prId: bounced.id };
    return primary("fix-pr", `${flaky ? "Retry" : "Fix"} PR #${n}`, sub, run([command]));
  }
  const id = pickActionPrId(prs);
  const pr = id === null ? undefined : prs.find((candidate) => candidate.id === id);
  if (pr) {
    const label = `${MANUAL_VERBS[pr.stage]} PR #${prNumber(pr.id)}`;
    const command: Command = { type: "ManualAdvancePr", prId: pr.id };
    return primary("advance-pr", label, "Push it toward users", run([command]));
  }
  return bounced ? limitedPrimary(state, fixCost) : null;
}

function promptSub(state: GameState, cost: number): string {
  const who =
    state.model.unlockedModelIds.length > 1 ? modelDisplayName(state.model.activeModelId) : "AI";
  return `${who} writes code · ${plural(cost, "token")}`;
}

function streamingPrimary(state: GameState, canPrompt: boolean, cost: number): DockPrimary {
  const streaming = state.editor.hunks.find((hunk) => hunk.status === "streaming");
  const progress = streaming ? Math.min(1, Math.max(0, streaming.streamProgress)) : 0;
  if (canPrompt) {
    return primary(
      "streaming",
      "Writing code…",
      `Tap to queue more · ${plural(cost, "token")}`,
      { kind: "prompt" },
      progress,
    );
  }
  return primary("streaming", "Writing code…", "The AI is typing", WAIT, progress);
}

function idlePrimary(state: GameState): DockPrimary {
  const pr = state.pipeline.pullRequests[0];
  if (pr)
    return primary("shipping", `PR #${prNumber(pr.id)} shipping…`, "It moves on its own", WAIT);
  if (state.sprint.activeTicketId === null) {
    return primary("done", "All tickets shipped", "Check Squawk for what's next", WAIT);
  }
  return primary("shipping", "Ticket written", "Finish the hunks above", WAIT);
}

function limitedPrimary(state: GameState, cost: number): DockPrimary {
  const { tokens, tokenRefillPerSec } = state.currencies;
  const missing = Math.max(0, cost - tokens);
  const sub =
    tokenRefillPerSec > 0
      ? `in ${formatShortDuration(missing / tokenRefillPerSec)}`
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
  return primary("prompt", "Prompt Code", promptSub(state, cost), { kind: "prompt" });
}

function openPrPrimary(state: GameState): DockPrimary {
  if (hasPrRoom(state)) {
    const command: Command = { type: "OpenPullRequest" };
    return primary("open-pr", "Open PR", "Ship the ticket to users", run([command]));
  }
  const blocker = pipelinePrimary(state);
  if (blocker) return blocker;
  const pr = state.pipeline.pullRequests[0];
  const label = pr ? `PR #${prNumber(pr.id)} shipping…` : "Pipeline full";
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

function buildSecondary(state: GameState, focus: DockFocus): DockSecondary | null {
  const hunk = findActiveHunk(state.editor.hunks);
  if (!hunk || (focus !== "lgtm" && focus !== "reviewing")) return null;
  if (hunk.status === "pending") {
    return { kind: "review", hunkId: hunk.id, label: "Review", sub: "+XP", key: "R" };
  }
  return { kind: "skim", hunkId: hunk.id, label: "Auto-scan", sub: "Skim · +XP", key: "S" };
}

/** Calm moments where the dock may offer a boss (never mid-judgement or mid-ship-blocker). */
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
  if (bossId === null || !boss) return null;
  return { label: `Start ${boss.name}`, command: { type: "StartBoss", bossId } };
}

/** Full dock snapshot for the current state. */
export function buildDockModel(state: GameState): DockModel {
  const main = buildDockPrimary(state);
  return {
    primary: main,
    secondary: buildSecondary(state, main.focus),
    offer: buildOffer(state, main.focus),
  };
}
