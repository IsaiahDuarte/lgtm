/**
 * Pure Ops Strip model (spec §3.2.2, Era 2+): the Tech Debt cell (meter, or the gold `The Rewrite`
 * key at 100 %), the agent pill (`◉◉ Quill Agent · writing · 3 queued`), and the Merge Lord pips /
 * badge (only with Quill Swarm). Hidden in Era 1 and during the finale. The Autopilot cell has its
 * own view (`autopilot-view.ts`). DOM-free.
 */
import { V6_TUNING } from "../core/content/v6/tuning-v6";
import { getOrgLanesSnapshot } from "../core/selectors/v6-selectors";
import {
  selectEraState,
  selectQuirkCuesView,
  selectTechDebtView,
} from "../core/selectors/v6-selectors";
import type { GameState } from "../core/state";
import { clockText } from "./count-up";
import { modelDisplayName } from "./hunk-meta";

/** Debt fill at or above this gets the static hazard texture. */
export const DEBT_HAZARD_PCT = 80;
/** Avatar dots drawn before `+N`. */
export const MAX_AGENT_DOTS = 3;

export type AgentStatus = "writing" | "waiting" | "idle";

export interface DebtCellModel {
  readonly pct: number;
  readonly pctText: string;
  readonly tone: "calm" | "warn" | "danger";
  readonly fill: string;
  readonly isHazard: boolean;
  readonly canRewrite: boolean;
  readonly ariaLabel: string;
}

export interface AgentPillModel {
  readonly dots: number;
  readonly extra: number;
  readonly modelName: string;
  readonly status: AgentStatus;
  readonly statusText: string;
  readonly queued: number;
  readonly queuedText: string;
}

export interface MergeLordModel {
  readonly visible: boolean;
  readonly isActive: boolean;
  /** One entry per pip: lit or not. */
  readonly pips: readonly boolean[];
  readonly badge: string;
  readonly ariaLabel: string;
}

export interface OpsStripModel {
  readonly visible: boolean;
  readonly debt: DebtCellModel | null;
  readonly agent: AgentPillModel;
  readonly mergeLord: MergeLordModel;
}

const STATUS_TEXT: Readonly<Record<AgentStatus, string>> = {
  writing: "writing",
  waiting: "waiting on you",
  idle: "idle",
};

/** Whether the strip shows at all: Era 2+ steady state, never during the finale. */
export function isOpsStripVisible(state: GameState): boolean {
  const era = selectEraState(state).era;
  return era === "foreman" || era === "org";
}

export function buildDebtCell(state: GameState): DebtCellModel | null {
  const debt = selectTechDebtView(state);
  if (!debt.visible) return null;
  const slow = String(debt.speedTaxPct);
  return {
    pct: debt.pct,
    pctText: debt.pctText,
    tone: debt.tone,
    fill: Math.min(1, Math.max(0, debt.level01)).toFixed(3),
    isHazard: debt.pct >= DEBT_HAZARD_PCT,
    canRewrite: debt.canRewrite,
    ariaLabel: `Tech debt ${String(debt.pct)} percent, slows agents by ${slow} percent`,
  };
}

function agentStatus(state: GameState): AgentStatus {
  const hunks = state.editor.hunks;
  if (hunks.some((hunk) => hunk.status === "streaming")) return "writing";
  return hunks.some((hunk) => hunk.status === "pending") ? "waiting" : "idle";
}

export function buildAgentPill(state: GameState): AgentPillModel {
  const agents = Math.max(1, getOrgLanesSnapshot(state).length);
  const queued = state.editor.hunks.filter((hunk) => hunk.status === "pending").length;
  const status = agentStatus(state);
  return {
    dots: Math.min(MAX_AGENT_DOTS, agents),
    extra: Math.max(0, agents - MAX_AGENT_DOTS),
    modelName: modelDisplayName(state.model.activeModelId),
    status,
    statusText: STATUS_TEXT[status],
    queued,
    queuedText: queued > 0 ? `${String(queued)} queued` : "",
  };
}

export function buildMergeLord(state: GameState): MergeLordModel {
  const quirks = selectQuirkCuesView(state);
  const isSwarm = state.model.activeModelId === "quill-swarm";
  const visible = isSwarm || quirks.mergeLordActive || quirks.mergeLordChain > 0;
  const target = Math.max(1, quirks.mergeLordTarget);
  const lit = Math.min(target, quirks.mergeLordChain);
  const mult = String(V6_TUNING.quirks.mergeLordCashMult);
  const clock = clockText(quirks.mergeLordRemainingSec);
  return {
    visible,
    isActive: quirks.mergeLordActive,
    pips: Array.from({ length: target }, (_, index) => index < lit),
    badge: quirks.mergeLordActive ? `MERGE LORD ×${mult} ${clock}` : "",
    ariaLabel: quirks.mergeLordActive
      ? `Merge Lord active, ${mult} times cash, ${clock} left`
      : `Merge Lord chain ${String(lit)} of ${String(target)}`,
  };
}

export function buildOpsStrip(state: GameState): OpsStripModel {
  return {
    visible: isOpsStripVisible(state),
    debt: buildDebtCell(state),
    agent: buildAgentPill(state),
    mergeLord: buildMergeLord(state),
  };
}
