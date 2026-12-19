/**
 * Pure V6 juice routing (spec §1.3): which particle tier and origin a domain event earns. The canvas
 * runs one small switch over the plan, so adding a tier never grows `fx-canvas.ts`. DOM-free.
 */
import type { DomainEvent } from "../core/events";

export type FxKind =
  "click" | "crit" | "oneshot" | "commit" | "ship" | "jackpot" | "necromancer" | "wander" | "shake";

/** Where a burst starts: the dock key, the canvas centre, the conveyor's Prod station, the PR card. */
export type FxOrigin = "anchor" | "center" | "conveyor" | "prcard";

export interface FxPlan {
  readonly kind: FxKind;
  readonly origin: FxOrigin;
}

const PLANS = {
  click: { kind: "click", origin: "anchor" },
  crit: { kind: "crit", origin: "anchor" },
  oneshot: { kind: "oneshot", origin: "prcard" },
  commit: { kind: "commit", origin: "center" },
  ship: { kind: "ship", origin: "center" },
  jackpot: { kind: "jackpot", origin: "conveyor" },
  necromancer: { kind: "necromancer", origin: "conveyor" },
  wander: { kind: "wander", origin: "prcard" },
  shake: { kind: "shake", origin: "center" },
} as const satisfies Readonly<Record<FxKind, FxPlan>>;

/** Events whose plan doesn't depend on the payload. */
const PLAN_BY_EVENT: Readonly<Partial<Record<DomainEvent["type"], FxPlan>>> = {
  IncidentTriggered: PLANS.shake,
  HunkCritted: PLANS.crit,
  OneShotLanded: PLANS.oneshot,
  CommitLanded: PLANS.commit,
  TicketShipped: PLANS.ship,
  ShipJackpot: PLANS.jackpot,
  TestNecromancerBounty: PLANS.necromancer,
};

/** The particle plan for one event, or null when it earns no canvas juice. */
export function fxPlanFor(event: DomainEvent): FxPlan | null {
  if (event.type === "HunkAccepted") return event.bountyDollars > 0 ? PLANS.click : null;
  if (event.type === "AgentWandered") return event.outcome === "viral" ? PLANS.wander : null;
  return PLAN_BY_EVENT[event.type] ?? null;
}

/** Every plan in a batch, with plain clicks dropped when the same batch already crits. */
export function fxPlansFor(events: readonly DomainEvent[]): readonly FxPlan[] {
  const plans = events.map(fxPlanFor).filter((plan): plan is FxPlan => plan !== null);
  if (!plans.some((plan) => plan.kind === "crit")) return plans;
  return plans.filter((plan) => plan.kind !== "click");
}
