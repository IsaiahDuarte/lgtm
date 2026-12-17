import { invariant } from "../assert";
import {
  getStoryTicketsForAct,
  getTicketDef as getCatalogTicketDef,
  getTicketsForAct,
} from "../content/catalog";
import type { TicketDef } from "../content/schemas";
import type { ActNumber, TicketId } from "../domain-types";

const RUNTIME_ID_SEPARATOR = "#";

/** Returns the ordered Act 1 non-filler story tickets that form the initial sprint backlog. */
export function getAct1StoryTickets(): readonly TicketDef[] {
  const storyTickets = getStoryTicketsForAct(1);
  invariant(storyTickets.length > 0, "ACT1_TICKETS must contain at least one story ticket");
  return storyTickets;
}

/** Returns the first Act 1 story ticket (guaranteed non-empty by invariant). */
export function getFirstAct1StoryTicket(): TicketDef {
  return getFirstStoryTicketForAct(1);
}

/** Returns the first non-filler story ticket for any act (1, 2, or 3). */
export function getFirstStoryTicketForAct(act: ActNumber): TicketDef {
  const first = getStoryTicketsForAct(act)[0];
  invariant(first !== undefined, `Act ${String(act)} must contain at least one story ticket`);
  return first;
}

/** Builds a deterministic runtime filler ticket ID rotating through authored filler templates for an act. */
export function makeFillerTicketId(fillerIndex: number, act: ActNumber = 1): TicketId {
  invariant(Number.isInteger(fillerIndex) && fillerIndex >= 1, "fillerIndex must be >= 1");
  const actTickets = getTicketsForAct(act);
  const fillerTemplates = actTickets.filter(
    (ticket) => ticket.isFiller && ticket.isBugTicket !== true,
  );
  const pool = fillerTemplates.length > 0 ? fillerTemplates : getStoryTicketsForAct(act);
  const template = pool[(fillerIndex - 1) % pool.length];
  invariant(template !== undefined, "Filler ticket template pool must not be empty");
  return `${template.id}${RUNTIME_ID_SEPARATOR}${String(fillerIndex)}`;
}

/** Builds a deterministic runtime bug-ticket ID rotating through authored bug-ticket templates for an act. */
export function makeBugTicketId(entitySeq: number, act: ActNumber = 1): TicketId {
  invariant(Number.isInteger(entitySeq) && entitySeq >= 1, "entitySeq must be >= 1");
  const actTickets = getTicketsForAct(act);
  const bugTemplates = actTickets.filter((ticket) => ticket.isBugTicket === true);
  const fillerTemplates = actTickets.filter(
    (ticket) => ticket.isFiller && ticket.isBugTicket !== true,
  );
  const pool = bugTemplates.length > 0 ? bugTemplates : fillerTemplates;
  const template = pool[(entitySeq - 1) % pool.length];
  invariant(template !== undefined, "Bug ticket template pool must not be empty");
  return `${template.id}${RUNTIME_ID_SEPARATOR}${String(entitySeq)}`;
}

/** Resolves any authored story ticket ID or runtime `<templateId>#<seq>` ticket ID across Acts 1-3. */
export function getTicketDef(ticketId: TicketId): TicketDef {
  return getCatalogTicketDef(ticketId);
}
