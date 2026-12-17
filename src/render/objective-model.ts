/**
 * Pure "what do I do right now?" model for the editor's Next-step guide: which of the four loop steps
 * (Prompt → Check → Commit → Ship) is current, one plain-English cue, and at most one action the guide
 * itself offers (Commit, Open PR, Merge/Approve/Deploy, Fix). DOM-free so it runs in Vitest (node).
 */
import type { Command } from "../core/commands";
import { getActBoss } from "../core/content/act23/bosses-endings";
import { getStoryTicketsForAct } from "../core/content/catalog";
import { CORE_TUNING } from "../core/content/events";
import type { EditorHunk, PipelineStage, PullRequest } from "../core/domain-types";
import { getAvailableBossIds } from "../core/selectors/selectors";
import type { GameState } from "../core/state";
import { findActiveHunk, plural, shouldOfferCommit } from "./hunk-meta";
import { pickActionPrId, prNumber } from "./pipeline-model";
import { canOpenPullRequest, isRateLimited, ticketHeading } from "./pipeline-status-model";

/** The four steps of the core loop, in order. */
export const OBJECTIVE_STEPS = ["prompt", "check", "commit", "ship"] as const;
export type ObjectiveStep = (typeof OBJECTIVE_STEPS)[number];

/** Short visible labels for the stepper. */
export const STEP_LABELS: Readonly<Record<ObjectiveStep, string>> = {
  prompt: "Prompt",
  check: "Check",
  commit: "Commit",
  ship: "Ship",
};

/** Accepts + reviews after which the Check cue drops the first-time explanation. */
export const CHECK_LESSON_HUNKS = 3;

/** The single action the guide offers itself (the editor and Prompt bar own the others). */
export interface ObjectiveAction {
  readonly label: string;
  /** Spoken name when it differs from `label` ("" = the visible label is the name). */
  readonly ariaLabel: string;
  readonly command: Command;
}

export interface Objective {
  /** Stable id of the situation (used as `data-focus`, e.g. to light up the Prompt bar). */
  readonly focus: string;
  readonly step: ObjectiveStep;
  readonly cue: string;
  readonly action: ObjectiveAction | null;
}

const MANUAL_VERBS: Readonly<Record<PipelineStage, string>> = {
  ci: "Run CI on",
  review: "Approve",
  merge: "Merge",
  deploy: "Deploy",
};

function ticketName(state: GameState): string {
  const id = state.sprint.activeTicketId;
  const heading = id === null ? null : ticketHeading(id);
  return heading === null ? "this ticket" : `ticket ${heading.split(" ")[0] ?? ""}`.trim();
}

/** True once the ticket already has every hunk it needs written (core rejects further prompts). */
export function isTicketFullyPrompted(state: GameState): boolean {
  const { sprint, editor } = state;
  if (sprint.activeTicketId === null) return true;
  return sprint.hunksCommittedInTicket + editor.hunks.length >= sprint.hunksRequiredForTicket;
}

function openPrObjective(state: GameState): Objective {
  return {
    focus: "open-pr",
    step: "ship",
    cue: `All code for ${ticketName(state)} is committed. Open a pull request to ship it.`,
    action: {
      label: "Open PR",
      ariaLabel: "Open PR to ship this ticket",
      command: { type: "OpenPullRequest" },
    },
  };
}

function commitObjective(state: GameState): Objective {
  const hunks = plural(state.editor.hunksAcceptedSinceLastCommit, "change");
  return {
    focus: "commit",
    step: "commit",
    cue: `${hunks} accepted. Commit to save progress on the ticket.`,
    action: { label: "Commit", ariaLabel: `Commit ${hunks}`, command: { type: "CommitHunks" } },
  };
}

function bouncedObjective(pr: PullRequest): Objective {
  const n = prNumber(pr.id);
  const isFlaky = pr.bounce?.isFlaky === true;
  return {
    focus: "fix-pr",
    step: "ship",
    cue: isFlaky
      ? `CI flaked on PR #${n}. Retry it to keep it moving.`
      : `A bug was caught in PR #${n}. Fix it so it can ship.`,
    action: {
      label: isFlaky ? `Retry PR #${n}` : `Fix PR #${n}`,
      ariaLabel: isFlaky ? `Retry PR ${n}` : `Fix PR ${n}`,
      command: { type: "FixBouncedPr", prId: pr.id },
    },
  };
}

function manualObjective(pr: PullRequest): Objective {
  const n = prNumber(pr.id);
  const verb = MANUAL_VERBS[pr.stage];
  return {
    focus: "advance-pr",
    step: "ship",
    cue: `PR #${n} is waiting on you. ${verb} it to push it toward users.`,
    action: {
      label: `${verb} PR #${n}`,
      ariaLabel: `${verb} PR ${n}`,
      command: { type: "ManualAdvancePr", prId: pr.id },
    },
  };
}

function checkObjective(state: GameState, hunk: EditorHunk): Objective {
  if (hunk.status === "reviewing") {
    return {
      focus: "reviewing",
      step: "check",
      cue: "Tap the line that looks wrong, or mark it clean.",
      action: null,
    };
  }
  const judged = state.stats.hunksAccepted + state.stats.hunksReviewed;
  return {
    focus: "check",
    step: "check",
    cue:
      judged < CHECK_LESSON_HUNKS
        ? "LGTM accepts it fast. Review lets you hunt for bugs first (+XP)."
        : "LGTM to accept, or Review to hunt for bugs.",
    action: null,
  };
}

function shipInFlight(state: GameState): Objective | null {
  const pr = state.pipeline.pullRequests[0];
  if (!pr) return null;
  const next = state.sprint.activeTicketId !== null ? " Start the next ticket meanwhile." : "";
  return {
    focus: "shipping",
    step: "ship",
    cue: `PR #${prNumber(pr.id)} is shipping on its own.${next}`,
    action: null,
  };
}

function promptObjective(state: GameState): Objective {
  if (state.editor.hunks.some((hunk) => hunk.status === "streaming")) {
    return { focus: "streaming", step: "prompt", cue: "The AI is writing code…", action: null };
  }
  if (isRateLimited(state)) {
    const queue = state.reviewQueue.length > 0 ? " Review the queue meanwhile." : "";
    return {
      focus: "limited",
      step: "prompt",
      cue: `Out of tokens. They refill on their own.${queue}`,
      action: null,
    };
  }
  return {
    focus: "prompt",
    step: "prompt",
    cue: "Tap Prompt to have the AI write the code.",
    action: null,
  };
}

function pipelineObjective(state: GameState): Objective | null {
  const prs = state.pipeline.pullRequests;
  const bounced = prs.find((pr) => pr.status === "bounced");
  if (bounced) return bouncedObjective(bounced);
  const actionId = pickActionPrId(prs);
  const manual = actionId === null ? undefined : prs.find((pr) => pr.id === actionId);
  return manual ? manualObjective(manual) : null;
}

/** Mirrors core's Act 1 → 2 promotion rule (render may not import core/progression). */
function canPromoteToAct2(state: GameState): boolean {
  if (state.clock.act !== 1) return false;
  const { shippedTicketIds } = state.sprint;
  const shipped = getStoryTicketsForAct(1).filter((ticket) => shippedTicketIds.includes(ticket.id));
  const { act1CompletionTickets, act1PromotionXpRequired } = CORE_TUNING.economy;
  return shipped.length >= act1CompletionTickets && state.currencies.xp >= act1PromotionXpRequired;
}

const PROMOTE_OBJECTIVE: Objective = {
  focus: "promote",
  step: "ship",
  cue: "Act 1 is done and your XP is in. Time for your perf review.",
  action: { label: "Get promoted to Act 2", ariaLabel: "", command: { type: "AdvanceToAct2" } },
};

/** Calm moments where the guide may offer an available Act boss instead of an empty action. */
const BOSS_OFFER_FOCUSES: ReadonlySet<string> = new Set(["prompt", "limited", "shipping", "done"]);

/** First startable Act boss while nothing else (boss, event, conflict, offer, cooldown) is running. */
export function availableBossId(state: GameState): string | null {
  const busy =
    state.boss !== null ||
    state.events.activeEvent !== null ||
    state.events.pendingWarning !== null ||
    state.mergeConflict !== null ||
    state.jobHopOffer !== null ||
    state.bossRetryCooldownSec > 0;
  return busy ? null : (getAvailableBossIds(state)[0] ?? null);
}

function withBossOffer(state: GameState, objective: Objective): Objective {
  const bossId = BOSS_OFFER_FOCUSES.has(objective.focus) ? availableBossId(state) : null;
  const boss = bossId === null ? undefined : getActBoss(bossId);
  if (bossId === null || !boss) return objective;
  const replay = state.defeatedBossIds.includes(bossId) ? " again" : "";
  return {
    focus: "boss",
    step: objective.step,
    cue: `Boss ready: ${boss.name}. Start it${replay} when you're set, or keep coding.`,
    action: { label: `Start ${boss.name}`, ariaLabel: "", command: { type: "StartBoss", bossId } },
  };
}

/** The current objective: promotion, ship blockers, judgement, prompting, then any Act boss offer. */
export function buildObjective(state: GameState): Objective {
  if (canPromoteToAct2(state)) return PROMOTE_OBJECTIVE;
  return withBossOffer(state, buildLoopObjective(state));
}

function buildLoopObjective(state: GameState): Objective {
  if (canOpenPullRequest(state)) return openPrObjective(state);
  if (shouldOfferCommit(state)) return commitObjective(state);
  const active = findActiveHunk(state.editor.hunks);
  const pipeline = pipelineObjective(state);
  if (pipeline && !active) return pipeline;
  if (active) return checkObjective(state, active);
  if (state.sprint.activeTicketId === null) {
    return (
      shipInFlight(state) ?? {
        focus: "done",
        step: "ship",
        cue: "Every ticket is shipped. Check Squawk for what's next.",
        action: null,
      }
    );
  }
  if (state.editor.hunks.some((hunk) => hunk.status === "streaming")) return promptObjective(state);
  if (isTicketFullyPrompted(state)) return shipInFlight(state) ?? promptObjective(state);
  return promptObjective(state);
}

/** Index of a step in the loop (0..3). */
export function stepIndex(step: ObjectiveStep): number {
  return OBJECTIVE_STEPS.indexOf(step);
}

const COMPACT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const SECONDS_PER_MINUTE = 60;

/** One-line celebration after a ticket ships: users gained, income now, escaped bugs. */
export function shipCue(
  ticketId: string,
  usersGained: number,
  escapedBugs: number,
  dollarsPerSec: number,
): string {
  const heading = ticketHeading(ticketId);
  const tid = heading === null ? "" : ` ${heading.split(" ")[0] ?? ""}`;
  const rate = `$${COMPACT.format(Math.max(0, dollarsPerSec) * SECONDS_PER_MINUTE)}/min`;
  const bugs = escapedBugs > 0 ? ` ${plural(escapedBugs, "bug")} slipped into prod.` : "";
  return `Shipped${tid}! +${COMPACT.format(Math.max(0, usersGained))} users, now earning ${rate}.${bugs}`;
}
