import { invariant } from "../assert";
import type { TicketDef } from "../content/schemas";
import { ACT1_TICKETS } from "../content/tickets";
import type { TicketId } from "../domain-types";

const RUNTIME_ID_SEPARATOR = "#";

const ALL_ACT1_TICKETS: readonly TicketDef[] = ACT1_TICKETS;

const ACT1_TICKET_MAP: ReadonlyMap<string, TicketDef> = new Map(
  ALL_ACT1_TICKETS.map((ticket) => [ticket.id, ticket]),
);

const STORY_TICKETS: readonly TicketDef[] = ALL_ACT1_TICKETS.filter((ticket) => !ticket.isFiller);

const FILLER_TEMPLATES: readonly TicketDef[] = ALL_ACT1_TICKETS.filter(
  (ticket) => ticket.isFiller && ticket.isBugTicket !== true,
);

const BUG_TICKET_TEMPLATES: readonly TicketDef[] = ALL_ACT1_TICKETS.filter(
  (ticket) => ticket.isBugTicket === true,
);

/** Returns the ordered Act 1 non-filler story tickets that form the initial sprint backlog. */
export function getAct1StoryTickets(): readonly TicketDef[] {
  invariant(STORY_TICKETS.length > 0, "ACT1_TICKETS must contain at least one story ticket");
  return STORY_TICKETS;
}

/** Returns the first Act 1 story ticket (guaranteed non-empty by invariant). */
export function getFirstAct1StoryTicket(): TicketDef {
  const first = STORY_TICKETS[0];
  invariant(first !== undefined, "ACT1_TICKETS must contain at least one story ticket");
  return first;
}

/** Builds a deterministic runtime filler ticket ID rotating through authored filler templates. */
export function makeFillerTicketId(fillerIndex: number): TicketId {
  invariant(Number.isInteger(fillerIndex) && fillerIndex >= 1, "fillerIndex must be >= 1");
  const pool = FILLER_TEMPLATES.length > 0 ? FILLER_TEMPLATES : STORY_TICKETS;
  const template = pool[(fillerIndex - 1) % pool.length];
  invariant(template !== undefined, "Filler ticket template pool must not be empty");
  return `${template.id}${RUNTIME_ID_SEPARATOR}${String(fillerIndex)}`;
}

/** Builds a deterministic runtime bug-ticket ID rotating through authored bug-ticket templates. */
export function makeBugTicketId(entitySeq: number): TicketId {
  invariant(Number.isInteger(entitySeq) && entitySeq >= 1, "entitySeq must be >= 1");
  const pool = BUG_TICKET_TEMPLATES.length > 0 ? BUG_TICKET_TEMPLATES : FILLER_TEMPLATES;
  const template = pool[(entitySeq - 1) % pool.length];
  invariant(template !== undefined, "Bug ticket template pool must not be empty");
  return `${template.id}${RUNTIME_ID_SEPARATOR}${String(entitySeq)}`;
}

/** Resolves any authored story ticket ID or runtime `<templateId>#<seq>` ticket ID to its TicketDef. */
export function getTicketDef(ticketId: TicketId): TicketDef {
  const exact = ACT1_TICKET_MAP.get(ticketId);
  if (exact !== undefined) {
    return exact;
  }
  const sepIndex = ticketId.indexOf(RUNTIME_ID_SEPARATOR);
  if (sepIndex > 0) {
    const baseId = ticketId.slice(0, sepIndex);
    const baseTemplate = ACT1_TICKET_MAP.get(baseId);
    if (baseTemplate !== undefined) {
      return { ...baseTemplate, id: ticketId };
    }
  }
  invariant(false, `Unknown ticket ID: ${ticketId}`);
}
