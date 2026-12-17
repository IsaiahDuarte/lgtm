/**
 * Pure model of the 1-row PR Progress Strip (recessed inset tray while moving, elevated only on
 * `action` or `bounced`): e.g. `Shipping PR #2 · Tests 2/4` with 4 mini stage pips, or
 * `PR #2 · Ready to merge — tap Merge below`. DOM-free so it runs in Vitest (node).
 */
import type { Command } from "../core/commands";
import { CORE_TUNING } from "../core/content/events";
import type { BugCatcher, PipelineStage, PullRequest } from "../core/domain-types";
import type { GameState } from "../core/state";
import { buildDockPrimary } from "./dock-model";
import { findTicket } from "./hunk-meta";
import { formatShortDuration, pickActionPrId, prNumber } from "./pipeline-model";

export type PrStripTone = "moving" | "action" | "bounced" | "shipped";

/** A one-tap action shown on the strip only when the Clicker Dock is busy with something else. */
export interface PrStripAction {
  readonly label: string;
  readonly command: Command;
}

export interface PrStripModel {
  readonly prId: string;
  readonly heading: string;
  readonly status: string;
  readonly tone: PrStripTone;
  /** Finished pipeline steps out of 4 (tests → review → merge → users). */
  readonly step: number;
  readonly extraCount: number;
  readonly action: PrStripAction | null;
  readonly ariaLabel: string;
}

/** Steps in the strip's 4-segment hairline. */
export const PR_STEPS = 4;

const STEP_INDEX: Readonly<Record<PipelineStage, number>> = {
  ci: 0,
  review: 1,
  merge: 2,
  deploy: 3,
};

const READY_COPY: Readonly<
  Record<PipelineStage, { readonly status: string; readonly verb: string }>
> = {
  ci: { status: "Ready for tests", verb: "Run CI" },
  review: { status: "Ready for approval", verb: "Approve" },
  merge: { status: "Ready to merge", verb: "Merge" },
  deploy: { status: "Ready to deploy", verb: "Deploy" },
};

const CATCHERS: Readonly<Record<BugCatcher, string>> = {
  ci: "in CI",
  priya: "by Priya",
  bot: "by the review bot",
};

/** A PR that just shipped (for the brief "Shipped to users" flash). */
export interface ShippedPr {
  readonly prId: string;
  readonly ticketId: string;
}

function stripHeading(prId: string, ticketId: string, tone: PrStripTone): string {
  const n = `PR #${prNumber(prId, ticketId)}`;
  if (tone === "moving") return `Shipping ${n}`;
  if (tone === "shipped") return `Shipped ${n}`;
  return n;
}

function spokenHeading(prId: string, ticketId: string, tone: PrStripTone): string {
  const base = stripHeading(prId, ticketId, tone);
  const ticket = findTicket(ticketId);
  return ticket ? `${base}: ${ticket.title}` : base;
}

function movingStatus(pr: PullRequest): string {
  const time = formatShortDuration(pr.stageRemainingSec);
  switch (pr.stage) {
    case "ci": {
      if (pr.ciChecksTotal <= 0) return `Tests… ${time}`;
      const passed = Math.min(pr.ciChecksPassed, pr.ciChecksTotal);
      return `Tests ${String(passed)}/${String(pr.ciChecksTotal)}`;
    }
    case "review":
      if (pr.reviewer === "priya") return `Priya reviewing · ${time}`;
      if (pr.reviewer === "bot") return `Bot checking · ${time}`;
      return `In review · ${time}`;
    case "merge":
      return `Merging · ${time}`;
    case "deploy":
      return `Deploying · ${time}`;
  }
}

/** The PR the strip leads with: a bounced one, then the one waiting for a tap, then the furthest along. */
export function pickLeadPr(prs: readonly PullRequest[]): PullRequest | null {
  const bounced = prs.find((pr) => pr.status === "bounced");
  if (bounced) return bounced;
  const actionId = pickActionPrId(prs);
  const action = prs.find((pr) => pr.id === actionId);
  if (action) return action;
  let lead: PullRequest | null = null;
  for (const pr of prs) {
    if (lead === null || STEP_INDEX[pr.stage] > STEP_INDEX[lead.stage]) lead = pr;
  }
  return lead;
}

function dockRuns(state: GameState, command: Command): boolean {
  const intent = buildDockPrimary(state).intent;
  if (intent.kind !== "commands") return false;
  const wanted = JSON.stringify(command);
  return intent.commands.some((cmd) => JSON.stringify(cmd) === wanted);
}

interface Needs {
  readonly status: string;
  readonly verb: string;
  readonly command: Command | null;
}

function needsFromPr(state: GameState, pr: PullRequest): Needs | null {
  if (pr.status === "bounced") {
    const flaky = pr.bounce?.isFlaky === true;
    const where = pr.bounce ? CATCHERS[pr.bounce.caughtBy] : "in CI";
    const canPay = state.currencies.tokens >= CORE_TUNING.pipeline.bouncedPrFixTokenCost;
    const status = flaky ? "Flaky CI" : `Bug caught ${where}`;
    if (!canPay) return { status: `${status} — fix when tokens refill`, verb: "", command: null };
    return {
      status,
      verb: flaky ? "Retry" : "Fix",
      command: { type: "FixBouncedPr", prId: pr.id },
    };
  }
  if (pr.status === "waiting_manual") {
    const copy = READY_COPY[pr.stage];
    return { ...copy, command: { type: "ManualAdvancePr", prId: pr.id } };
  }
  return null;
}

function stripTone(pr: PullRequest, needs: Needs | null): PrStripTone {
  if (pr.status === "bounced") return "bounced";
  return needs === null ? "moving" : "action";
}

function inFlight(state: GameState, pr: PullRequest, extraCount: number): PrStripModel {
  const needs = needsFromPr(state, pr);
  const tone = stripTone(pr, needs);
  const head = stripHeading(pr.id, pr.ticketId, tone);
  const step = STEP_INDEX[pr.stage];
  const command = needs?.command ?? null;
  const dockHasIt = command !== null && dockRuns(state, command);
  const status = needs
    ? `${needs.status}${dockHasIt ? ` — tap ${needs.verb} below` : ""}`
    : movingStatus(pr);
  const action = command && !dockHasIt ? { label: needs?.verb ?? "", command } : null;
  const more = extraCount > 0 ? `, ${String(extraCount)} more in flight` : "";
  return {
    prId: pr.id,
    heading: head,
    status,
    tone,
    step,
    extraCount,
    action,
    ariaLabel: `${spokenHeading(pr.id, pr.ticketId, tone)}. ${status}${more}`,
  };
}

/** Strip contents for the current state, the brief "Shipped" flash, or null (strip hidden). */
export function buildPrStrip(state: GameState, shipped: ShippedPr | null): PrStripModel | null {
  const prs = state.pipeline.pullRequests;
  const lead = pickLeadPr(prs);
  if (lead) return inFlight(state, lead, prs.length - 1);
  if (shipped === null) return null;
  const head = stripHeading(shipped.prId, shipped.ticketId, "shipped");
  const status = "Shipped to users ✓";
  return {
    prId: shipped.prId,
    heading: head,
    status,
    tone: "shipped",
    step: PR_STEPS,
    extraCount: 0,
    action: null,
    ariaLabel: `${spokenHeading(shipped.prId, shipped.ticketId, "shipped")}. Shipped to users`,
  };
}
