/**
 * Pure company + live product version label for the header (`Bluefin v0.1`, `Sprout v1.0`): the
 * minor version counts tickets shipped in the current act, so every ship visibly bumps the product.
 */
import { ALL_TICKETS } from "../core/content/catalog";
import type { ActNumber } from "../core/domain-types";
import type { GameState } from "../core/state";
import { workspaceName } from "./squawk-model";

/** Version major per act: Bluefin's Claims Portal (0.x), its Act 2 AI rewrite (2.x), Sprout (1.x). */
export const VERSION_MAJOR: Readonly<Record<ActNumber, number>> = { 1: 0, 2: 2, 3: 1 };

const ACT_BY_TICKET = new Map(ALL_TICKETS.map((ticket) => [ticket.id, ticket.act]));

function ticketAct(ticketId: string): ActNumber | undefined {
  return ACT_BY_TICKET.get(ticketId) ?? ACT_BY_TICKET.get(ticketId.split("#")[0] ?? "");
}

/** Tickets shipped during `act` (runtime `id#seq` ids included). */
export function shippedInAct(shippedTicketIds: readonly string[], act: ActNumber): number {
  return shippedTicketIds.filter((id) => ticketAct(id) === act).length;
}

/** `v0.3`: act major + tickets shipped this act. */
export function productVersion(act: ActNumber, shippedCount: number): string {
  return `v${String(VERSION_MAJOR[act])}.${String(Math.max(0, Math.floor(shippedCount)))}`;
}

/** Header identity text: `Act 1 · Bluefin v0.1`. */
export interface VersionLabel {
  readonly act: string;
  readonly company: string;
  readonly version: string;
  readonly ariaLabel: string;
}

/** Everything the header's identity chip renders for the current state. */
export function versionLabel(state: GameState): VersionLabel {
  const { act } = state.clock;
  const shipped = shippedInAct(state.sprint.shippedTicketIds, act);
  const company = workspaceName(act);
  const version = productVersion(act, shipped);
  const features = shipped === 1 ? "1 feature shipped" : `${String(shipped)} features shipped`;
  return {
    act: `Act ${String(act)}`,
    company,
    version,
    ariaLabel: `Act ${String(act)}, ${company} ${version}, ${features}`,
  };
}
