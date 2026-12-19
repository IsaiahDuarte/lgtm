/**
 * Pure model of the single-spot Clicker Dock: ONE primary action (Prompt / LGTM / Commit & Open
 * PR #N / Merge PR #N / …) that Space always presses on the left, the fixed Review key on the
 * right (`Review` → `Review N/M` on R: `dock-review.ts`), a token fuel gauge inside the Prompt
 * button, and the persistent challenge queue chip (`dock-offer.ts`). DOM-free (Vitest).
 */
import type { Command } from "../core/commands";
import { ALL_UPGRADES } from "../core/content/catalog";
import { CORE_TUNING } from "../core/content/events";
import type { PullRequest } from "../core/domain-types";
import { getDerivedStats } from "../core/selectors/selectors";
import { selectAutopilotView, selectComboView } from "../core/selectors/v6-selectors";
import { selectAct1AutomationView } from "../core/selectors/v9-selectors";
import type { GameState } from "../core/state";
import { withComboChip } from "./combo-model";
import { clockText } from "./count-up";
import { buildFuel } from "./dock-fuel";
import { buildDockOffer } from "./dock-offer";
import { buildHunkVerbs } from "./dock-review";
import type { DockModel, DockPrimary } from "./dock-types";
import { WAIT, dockPrimary as primary, runCommands as run, tokenCostText } from "./dock-types";
import { findActiveHunk, findTicket, shouldOfferCommit } from "./hunk-meta";
import { changeProgress, formatPrReadySub, isTicketFullyPrompted } from "./objective-model";
import { formatShortDuration, pickActionPrId, prNumberOf } from "./pipeline-model";
import { canOpenPullRequest } from "./pipeline-status-model";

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

function streamingPrimary(state: GameState, canPrompt: boolean, isLatched: boolean): DockPrimary {
  const streaming = state.editor.hunks.find((hunk) => hunk.status === "streaming");
  const progress = streaming ? Math.min(1, Math.max(0, streaming.streamProgress)) : 0;
  const fuel = buildFuel(state);
  if (isLatched) {
    return primary(
      "streaming",
      "Writing code…",
      "Auto-prompting · tap to release",
      run([{ type: "TogglePromptLatch", enabled: false }]),
      { progress, fuel, latched: true },
    );
  }
  if (canPrompt) {
    return primary(
      "streaming",
      "Writing code…",
      "Tap to queue the next",
      { kind: "prompt" },
      { progress, fuel },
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
  const isLatched = selectAct1AutomationView(state).promptLatchActive;
  if (state.editor.hunks.some((hunk) => hunk.status === "streaming")) {
    return streamingPrimary(state, canAfford && !isFull, isLatched);
  }
  if (isFull) return idlePrimary(state);
  if (!canAfford) return limitedPrimary(state, cost);
  const fuel = buildFuel(state);
  if (isLatched) {
    return primary(
      "prompt",
      "Prompt",
      "Auto-prompting · tap to release",
      run([{ type: "TogglePromptLatch", enabled: false }]),
      { fuel, latched: true },
    );
  }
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

/** During the 60s Autopilot the key hands back control (neutral face, never the approve fill). */
function autopilotPrimary(state: GameState): DockPrimary | null {
  const autopilot = selectAutopilotView(state);
  if (!autopilot.isRunning) return null;
  const sub = `${clockText(autopilot.remainingSec)} · tap to take back control`;
  const cancel = run([{ type: "CancelAutopilot" }]);
  return primary("autopilot", "Agents have the wheel", sub, cancel, { progress: autopilot.ratio });
}

/** The one action under the thumb: ship blockers, then judgement, then the PR, then prompting. */
export function buildDockPrimary(state: GameState): DockPrimary {
  const autopilot = autopilotPrimary(state);
  if (autopilot) return autopilot;
  if (canOpenPullRequest(state)) return openPrPrimary(state);
  if (shouldOfferCommit(state)) return commitPrimary(state);
  const active = findActiveHunk(state.editor.hunks);
  if (active) return buildHunkVerbs(state, active).primary;
  return pipelinePrimary(state) ?? writePrimary(state);
}

/** Full dock snapshot for the current state. */
export function buildDockModel(state: GameState): DockModel {
  const main = withComboChip(buildDockPrimary(state), selectComboView(state));
  const active = findActiveHunk(state.editor.hunks);
  const secondary =
    main.focus === "lgtm" && active ? buildHunkVerbs(state, active).secondary : null;
  return { primary: main, secondary, offer: buildDockOffer(state) };
}
