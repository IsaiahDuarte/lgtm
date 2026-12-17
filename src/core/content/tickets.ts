import type { TicketDef } from "./schemas";
import { ACT1_EARLY_TICKETS } from "./tickets-early";
import { ACT1_FILLER_TICKETS } from "./tickets-filler";
import { ACT1_LATE_TICKETS } from "./tickets-late";

/**
 * Complete Act 1 Bluefin backlog: 20 story tickets (#1-#20, `isFiller: false`) followed by
 * generated filler and bug-ticket templates (`isFiller: true`).
 */
export const ACT1_TICKETS = [
  ...ACT1_EARLY_TICKETS,
  ...ACT1_LATE_TICKETS,
  ...ACT1_FILLER_TICKETS,
] as const satisfies readonly TicketDef[];
